# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""Sends the emails that wait in the database, in the background. lib/mail.ts does the same in TypeScript: change both together."""
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
import json
import os
import smtplib
import sqlite3
import ssl
import time

from port.store import database_path

TRIES, STUCK, AT_ONCE, WAIT = 3, 300, 20, 20


def deliver():
    """Takes the emails that wait, so that no other program sends them too, and sends them one after the other."""
    db = sqlite3.connect(database_path(), timeout=10, isolation_level=None)
    db.row_factory = sqlite3.Row
    try:
        now = int(time.time())
        db.execute("BEGIN IMMEDIATE")
        found = db.execute("SELECT payload FROM company").fetchone()
        if not found:
            db.execute("ROLLBACK")
            return
        company = json.loads(found["payload"])
        rows = db.execute("SELECT * FROM mails WHERE state = 'Waiting' OR state = 'Sending' AND changed < ? ORDER BY id LIMIT ?", (now - STUCK, AT_ONCE)).fetchall()
        wanted = company.get("mail") or {}
        if not wanted.get("on"):
            rows = []
        for row in rows:
            db.execute("UPDATE mails SET state = 'Sending', changed = ? WHERE id = ?", (now, row["id"]))
        db.execute("COMMIT")
        for row in rows:
            try:
                send(wanted, company["name"], row)
                state, error = "Sent", ""
            except Exception as problem:  # Whatever went wrong is shown on the list of emails
                state, error = "Waiting" if row["tries"] + 1 < TRIES else "Failed", " ".join(str(problem).split())[:300] or type(problem).__name__
            db.execute("UPDATE mails SET state = ?, tries = tries + 1, changed = ?, error = ? WHERE id = ?", (state, int(time.time()), error, row["id"]))
    finally:
        db.close()


def send(wanted, name, row):
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = f"{name.replace('"', '')} <{wanted['from']}>" if name.isascii() and name.replace(" ", "").isalnum() else wanted["from"], row["recipient"], " ".join(row["subject"].split())
    message["Date"], message["Message-ID"] = formatdate(row["time"]), make_msgid(domain=wanted["from"].split("@")[1])
    message.set_content(row["body"], cte="base64")
    local = wanted["host"] in ("127.0.0.1", "localhost")
    password = os.environ.get("TOTE_MAIL_PASSWORD", "")
    server = smtplib.SMTP_SSL(wanted["host"], wanted["port"], timeout=WAIT, context=ssl.create_default_context()) if wanted["security"] == "TLS" else smtplib.SMTP(wanted["host"], wanted["port"], timeout=WAIT)
    with server:
        if wanted["security"] == "STARTTLS":
            server.starttls(context=ssl.create_default_context())
        if wanted["user"]:
            if not password:
                raise RuntimeError("TOTE_MAIL_PASSWORD is not set")
            if not local and os.environ.get("TOTE_MAIL_HOST") and wanted["host"] != os.environ["TOTE_MAIL_HOST"]:
                raise RuntimeError("The password is only sent to the mail server named in TOTE_MAIL_HOST")
            if wanted["security"] == "None" and not local:
                raise RuntimeError("The password is not sent over a connection that is not secured")
            server.login(wanted["user"], password)
        server.send_message(message)

