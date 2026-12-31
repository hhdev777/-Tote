# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""The Python version: the same pages as the React version, with the business logic in port/store.py.

The pages are the built React interface in ui-build/ (npm run build), so both versions look the same by construction.
"""
import json
import mimetypes
import os
from pathlib import Path
import re
from socketserver import ThreadingMixIn
import sys
import threading
import traceback
from urllib.parse import unquote
from wsgiref.simple_server import WSGIRequestHandler, WSGIServer, make_server

from port import push, rates, watch
from port.store import REMEMBER_SECONDS, Store, outside

PAGES = Path(__file__).resolve().parents[1] / "ui-build"
LIMIT = 1024 * 1024
BUILD = (PAGES / "build.txt").read_text().strip() if (PAGES / "build.txt").is_file() else ""
# The few scripts written in the pages themselves, by their digest (scripts/build.mjs). Any other, put there by someone else, does not run
SCRIPTS = (PAGES / "scripts.txt").read_text().strip() if (PAGES / "scripts.txt").is_file() else ""
SHORT = json.loads((PAGES.parent / "lib/legal.json").read_text())["short"]
# Browsers share cookies between ports, so a second company on this computer needs a name of its own (scripts/trial.mjs)
COOKIE = os.environ.get("TOTE_COOKIE", "") if re.fullmatch("[a-z_]{1,40}", os.environ.get("TOTE_COOKIE", "")) else "tote_session"
MAILS = ("post", "mails.retry", "mails.test")  # What may leave an email to send
REASONS = {200: "OK", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 409: "Conflict",
           413: "Content Too Large", 429: "Too Many Requests", 500: "Internal Server Error", 503: "Service Unavailable"}
SAFE = [("X-Frame-Options", "DENY"), ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer"),
        # No other site may show these pages, load from them or be sent what is typed in them, and search engines keep no copy
        ("Content-Security-Policy", f"{watch.WATCH['policy']} {SCRIPTS}"),
        ("Cross-Origin-Resource-Policy", "same-origin"), ("Cross-Origin-Opener-Policy", "same-origin"),
        ("Permissions-Policy", "camera=(), microphone=(), geolocation=()"), ("X-Robots-Tag", "noindex, nofollow, noarchive, noai, noimageai")]


def application(environ, start_response):
    def answer(status, body, kind="application/json", *headers):
        data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode()
        cache = [] if any(name == "Cache-Control" for name, _ in headers) else [("Cache-Control", "no-store")]
        start_response(f"{status} {REASONS[status]}", [("Content-Type", kind), ("Content-Length", str(len(data))), ("X-Tote-Build", BUILD), *SAFE, *cache, *headers])
        return [data]

    # Only this computer and the address it is shared at, and only this app's own pages.
    host, path, method = environ.get("HTTP_HOST", ""), environ.get("PATH_INFO", "/"), environ["REQUEST_METHOD"]
    here = re.fullmatch(r"(127\.0\.0\.1|localhost)(:[0-9]+)?", host)
    ip = environ.get("HTTP_CF_CONNECTING_IP", "")  # From outside, the service that carries the pages names the address
    caller = {"ip": "127.0.0.1" if here else ip if re.fullmatch("[0-9a-fA-F:.]{2,45}", ip) else "Unknown", "agent": environ.get("HTTP_USER_AGENT", "")}
    own = re.search(rf"(?:^|; ){COOKIE}_own=([0-9a-f]{{64}})(?:;|$)", environ.get("HTTP_COOKIE", ""))
    caller["own"] = own[1] if own else ""
    unknown = not here and f"https://{host}" != outside()
    what = "Opened under an unknown address" if unknown else watch.suspect(bool(here), path, caller["agent"])
    if what:
        Store().strange(caller, what, host if unknown else path)
        return answer(403, SHORT.encode(), "text/plain; charset=utf-8")
    if path == "/api":
        if method != "POST":
            return answer(405, {"error": "Request not allowed"})
        origin = environ.get("HTTP_ORIGIN", "")
        if origin != f"{'http' if here else 'https'}://{host}":
            Store().strange(caller, "Called from another site" if origin else "Read without the app's pages", origin or caller["agent"])
            return answer(403, {"error": "Request not allowed"})
        if environ.get("CONTENT_TYPE") != "application/json":
            return answer(403, {"error": "Request not allowed"})
        length = environ.get("CONTENT_LENGTH") or "0"
        if not length.isdigit() or int(length) > LIMIT:
            left = min(int(length), 8 * LIMIT) if length.isdigit() else 0  # Read on for a while, or the browser loses the answer
            while left > 0 and (part := environ["wsgi.input"].read(min(left, 65536))):
                left -= len(part)
            return answer(413, {"error": "Request is too large"})
        try:
            given = json.loads(environ["wsgi.input"].read(int(length)).decode("utf-8"))
        except (ValueError, RecursionError):
            return answer(400, {"error": "Request is not valid"})
        cookie = re.search(rf"(?:^|; ){COOKIE}=([0-9a-f]{{64}})(?:;|$)", environ.get("HTTP_COOKIE", ""))
        try:
            store = Store()
            status, body, token = store.handle(given, cookie[1] if cookie else "", caller)
            if status == 200 and given.get("action") == "rates.look":
                return answer(*rates.worth(body))
        except Exception:
            traceback.print_exc()
            return answer(500, {"error": "Something went wrong. Nothing was saved."})
        if status == 200 and (store.leaves or isinstance(given, dict) and given.get("action") in MAILS):
            push.start()
        # Without Remember me the cookie goes when the browser closes, and the session ends after 12 hours in any case.
        age = "; Max-Age=0" if not token else f"; Max-Age={REMEMBER_SECONDS}" if given.get("remember") is True else ""
        keep = [] if token is None else [("Set-Cookie", f"{COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict{'' if here else '; Secure'}{age}")]
        if store.own_key:  # 400 days, the longest a browser keeps one
            keep.append(("Set-Cookie", f"{COOKIE}_own={store.own_key}; Path=/; HttpOnly; SameSite=Strict{'' if here else '; Secure'}; Max-Age=34560000"))
        return answer(status, body, "application/json", *keep)
    if method not in ("GET", "HEAD"):
        return answer(405, {"error": "Request not allowed"})
    file = (PAGES / ("index.html" if path == "/" else unquote(path).lstrip("/"))).resolve()
    if not file.is_relative_to(PAGES) or not file.is_file():
        return answer(404, b"Not found", "text/plain")
    kind = {".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".js": "text/javascript", ".webmanifest": "application/manifest+json"}.get(file.suffix) or mimetypes.guess_type(file.name)[0] or "application/octet-stream"
    kind += "; charset=utf-8" if kind.startswith("text/") else ""
    return answer(200, file.read_bytes(), kind, *([("Cache-Control", "public, max-age=31536000, immutable")] if path.startswith("/_next/static/") else []))


class Server(ThreadingMixIn, WSGIServer):
    daemon_threads = True
    request_queue_size = 64


class Handler(WSGIRequestHandler):
    def log_message(self, *_):
        pass


if __name__ == "__main__":
    if not (PAGES / "index.html").is_file():
        sys.exit("The pages are not built yet. Run: npm run build")
    port = int(os.environ.get("PORT", "3410"))
    print(f"http://127.0.0.1:{port}")
    threading.Thread(target=push.clock, daemon=True).start()
    make_server("127.0.0.1", port, application, server_class=Server, handler_class=Handler).serve_forever()
