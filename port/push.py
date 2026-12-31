# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""Wakes the phones and computers that have something new to show. lib/push.ts does the same in TypeScript: change both together."""
from base64 import urlsafe_b64encode
from concurrent.futures import ThreadPoolExecutor
import json
import sys
import threading
import time
import traceback
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from port import mail, notices, p256
from port.store import Store

WAIT, HOURS, EVERY = 10, 12, 30


class Stay(HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None


def part(value):
    return urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode()).rstrip(b"=").decode()


def wake(work, device):
    """Whether one device was reached, and whether it is gone."""
    place = urlsplit(device["endpoint"])
    said = f"{part({'typ': 'JWT', 'alg': 'ES256'})}.{part({'aud': f'{place.scheme}://{place.netloc}', 'exp': int(time.time()) + HOURS * 3600, 'sub': work['from'] or 'mailto:notifications@example.com'})}"
    token = f"{said}.{urlsafe_b64encode(p256.sign(work['key'], said.encode())).rstrip(b'=').decode()}"
    try:
        with build_opener(Stay).open(Request(device["endpoint"], data=b"", method="POST", headers={"TTL": "86400", "Urgency": "high", "Content-Type": "application/octet-stream", "Authorization": f"vapid t={token}, k={work['publicKey']}"}), timeout=WAIT) as got:
            got.read()
        return True, False
    except HTTPError as problem:
        if problem.code in (404, 410):
            return True, True
        print(f"Notification refused: {problem.code} by {place.hostname}", file=sys.stderr)
    except OSError as problem:
        print(f"Notification not sent: {problem}", file=sys.stderr)
    return False, False


def push():
    work = []
    Store().quiet(lambda one: work.append(notices.claim(one)))
    if not work or not work[0]:
        return
    work = work[0]
    with ThreadPoolExecutor(8) as pool:
        found = list(pool.map(lambda device: wake(work, device), work["devices"]))
    gone, reached = [device["id"] for device, (_, over) in zip(work["devices"], found) if over], not found or any(one for one, _ in found)
    if gone or not reached:
        Store().quiet(lambda one: notices.settle(one, work["ids"], gone, reached))


def leave():
    """Everything that waits to leave."""
    for send in (push, mail.deliver):
        try:
            send()
        except Exception:
            traceback.print_exc()


def start():
    """The answer to the person does not wait for the mail server, nor for the phones."""
    threading.Thread(target=leave, daemon=True).start()


def clock():
    """While Tote runs, notifications go out also when nobody has it open."""
    while True:
        time.sleep(EVERY)
        try:
            if Store().clock():
                leave()
        except Exception:
            traceback.print_exc()
