# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""The notifications of each person: what the bell shows, what they keep, clear, delete or put off, and what goes to their phone and email.

lib/notices.ts does the same in TypeScript: change both together. A message to a phone carries no content: the phone asks for it with a
key of its own (public/sw.js), so nothing of the company passes through the services of the phone makers.
"""
from base64 import urlsafe_b64encode
from contextlib import contextmanager
import json
import os
import re
import secrets
from urllib.parse import quote

from port import p256
from port.store import Refused, digest, dump, mail, outside, person, whole, words

TABLES = (
    "notices (user INTEGER NOT NULL, item TEXT NOT NULL, state TEXT NOT NULL, until INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (user, item))",
    "devices (id INTEGER PRIMARY KEY, user INTEGER NOT NULL, key TEXT NOT NULL UNIQUE, endpoint TEXT NOT NULL UNIQUE, name TEXT NOT NULL, made INTEGER NOT NULL, last INTEGER NOT NULL, ends INTEGER NOT NULL)",
    "outbox (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, user INTEGER NOT NULL, item TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, query TEXT NOT NULL, state TEXT NOT NULL, tries INTEGER NOT NULL)",
    "pushkey (id INTEGER PRIMARY KEY CHECK (id = 1), payload TEXT NOT NULL)",
)
DAY, HOUR, KEEPS, MOST, DEVICES = 86400, 3600, (0, 1, 7, 30, 90), 100, 10
ITEM, TODO = r"e[1-9][0-9]{0,11}|n:(expired|expiring|short|discounts|branches|signs)", ("expired", "expiring", "short")
KINDS = ("invoices", "orders", "discounts", "queries", "stock", "signs")
SERVICES = r"https://(fcm\.googleapis\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]*\.?push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[\x21-\x7e]{1,900}"
LOCAL = r"http://127\.0\.0\.1:[0-9]{2,5}/[A-Za-z0-9_/-]{1,100}"  # Only for the checks, which play the service of a phone maker on this computer
LIVE = "(ends = 0 OR ends > ?)"
PLACE = {"expired": "EXPIRY", "expiring": "EXPIRY", "short": "MINIMUM", "discounts": "DISCOUNTS", "branches": "STOCK_TRANSFERS"}


def plural(count, one, many):
    return f"{count} {one if count == 1 else many}"


def grouped(value):
    whole_part, _, part = value.partition(".")
    return re.sub(r"\B(?=([0-9]{3})+$)", ",", whole_part) + "." + part.rstrip("0").ljust(2, "0")


# ---- What someone chose
def choices_of(self, user):
    found = self.row("SELECT value FROM prefs WHERE user = ? AND key = 'notify'", user)
    return {"keep": 30, "email": "", "mail": False, "own": False, "kinds": list(KINDS), **(json.loads(found["value"]) if found else {})}


def ends(self, user):
    """When someone came with a temporary link, their notifications end with it."""
    found = self.row("SELECT expires FROM links WHERE user = ? AND expires > ?", user, self.now)
    return found["expires"] if found else 0


def mail_ready(self):
    wanted = self.company.get("mail") or {}
    return bool(wanted.get("on") and wanted.get("people"))


@contextmanager
def acting(self, row):
    """Works for a moment as someone else, to see what they may see."""
    before, self.user = self.user, person(row)
    try:
        yield
    finally:
        self.user = before


def mark(self, user, item):
    return self.row("SELECT state,until,count FROM notices WHERE user = ? AND item = ?", user, item)


def counted(self, user, item):
    found = mark(self, user, item)
    return found["count"] if found else 0


def put(self, user, item, state, until=0, count=0):
    self.db.execute("INSERT INTO notices VALUES (?, ?, ?, ?, ?) ON CONFLICT(user, item) DO UPDATE SET state = excluded.state, until = excluded.until, count = excluded.count", (user, item, state, until, count))


# ---- What the bell shows
def known(self):
    """What happened that this person may know about: a condition on events, with its values."""
    sites, wanted = self.mine(), ["type IN ('Discount approved','Discount refused','Query asked','Query answered','Query reminder') AND person = ?"]
    if self.can("invoices.view"):
        wanted.append("type IN ('Created','Posted') AND kind = 'invoice'")
    if self.can("orders.view"):
        wanted.append("type = 'Samples'")
    if self.can("transfers.create"):
        wanted.append("type = 'Branch order'")
    if self.can("discounts.validate"):
        wanted.append("type = 'Discount asked'")
    return f"({' OR '.join(f'({one})' for one in wanted)}) AND site IN ({','.join('?' for _ in sites) or repr('')})", [self.user["username"], *sites]


def listed(self, view):
    """The events of one list: now, snoozed or cleared."""
    user, (may, values), keep = self.user["id"], known(self), choices_of(self, self.user["id"])["keep"]
    cleared, deleted, oldest = counted(self, user, "*cleared"), counted(self, user, "*deleted"), self.now - keep * DAY if keep else 0
    start, every = f"FROM events e LEFT JOIN notices n ON n.user = ? AND n.item = 'e' || e.id WHERE {may}", [user, *values]
    if view == "snoozed":
        return f"{start} AND n.state = 'snoozed' AND n.until > ?", [*every, self.now]
    if view == "cleared":
        return f"{start} AND e.time >= ? AND (n.state = 'cleared' OR n.state IS NULL AND e.id <= ? AND e.id > ?)", [*every, oldest, cleared, deleted]
    return (f"{start} AND (n.state IN ('kept','back') OR n.state = 'snoozed' AND n.until <= ? OR e.time >= ? AND (n.state = 'here' OR n.state IS NULL AND e.id > ?))",
            [*every, self.now, oldest, max(cleared, deleted)])


def party_of(self, code):
    found = self.record("customers", code) or self.record("suppliers", code) or self.record("sites", code)
    return found["name"] if found else ""


def alerts(self, r):
    """The bell: what happened that this person may know about, and what needs doing now."""
    user, view = self.user["id"], r.get("view") if r.get("view") in ("snoozed", "cleared") else "now"
    (start, values), now, (live, live_of), (put_off, put_off_of) = listed(self, view), pending(self, self.mine()), listed(self, "now"), listed(self, "snoozed")
    seen = self.row("SELECT value FROM prefs WHERE user = ? AND key = 'seen'", user)
    for key, count in now.items():  # What was cleared comes back as soon as there is more of it
        self.db.execute("UPDATE notices SET count = ? WHERE user = ? AND item = ? AND state = 'cleared' AND count > ?", (count, user, "n:" + key, count))
    hidden = [{"item": row["item"][2:], "snoozed": row["state"] == "snoozed" and row["until"] > self.now, "until": row["until"], "count": row["count"]}
              for row in self.rows("SELECT item,state,until,count FROM notices WHERE user = ? AND item LIKE 'n:%'", user)]
    rows = self.rows(f"SELECT e.*, coalesce(n.state,'') AS mark, coalesce(n.until,0) AS until {start} ORDER BY e.id DESC LIMIT 50", *values)
    return {"view": view, "events": [{**dict(row), "partyName": party_of(self, row["party"])} for row in rows], "now": now, "days": self.company["expiryDays"],
            "hidden": [row for row in hidden if row["snoozed"] or row["count"] > 0],
            "unread": self.row(f"SELECT count(*) AS n {live} AND (e.id > ? OR n.state IN ('back','snoozed'))", *live_of, json.loads(seen["value"]) if seen else 0)["n"],
            "snoozed": self.row(f"SELECT count(*) AS n {put_off}", *put_off_of)["n"]}


def whole_of(value, name, low, high):
    if not whole(value) or not low <= value <= high:
        raise Refused(f"{name} is not valid")
    return value


def alerts_seen(self, r):
    given = r.get("id")
    if isinstance(given, bool) or not re.fullmatch(r"[0-9]{1,12}", str(given)):
        raise Refused("Alert is not valid")
    user, keep = self.user["id"], choices_of(self, self.user["id"])["keep"]
    self.keep_pref("seen", str(int(given)))
    self.db.execute("UPDATE notices SET state = 'here' WHERE user = ? AND (state = 'back' OR state = 'snoozed' AND until <= ?)", (user, self.now))
    if keep:  # What is over for good leaves no trace here either. The activity report keeps the work of the company
        self.db.execute("DELETE FROM notices WHERE user = ? AND state <> 'kept' AND state <> 'snoozed' AND item IN (SELECT 'e' || id FROM events WHERE time < ?)", (user, self.now - keep * DAY))
    return {}


def change(self, r):
    """Keep, clear, delete, put off or bring back; one, or all of a list."""
    user, what = self.user["id"], r.get("what")
    if what in ("clearAll", "deleteAll"):
        if what == "clearAll":
            to = whole_of(r.get("to"), "Alert", 0, 999999999999)
            put(self, user, "*cleared", "", 0, max(to, counted(self, user, "*cleared")))
            self.db.execute("DELETE FROM notices WHERE user = ? AND state IN ('here','back') AND item LIKE 'e%'", (user,))
            for key, count in (r["counts"] if isinstance(r.get("counts"), dict) else {}).items():
                if re.fullmatch(ITEM, "n:" + key):
                    put(self, user, "n:" + key, "cleared", 0, whole_of(count, "Number", 0, 999999999))
        else:
            put(self, user, "*deleted", "", 0, counted(self, user, "*cleared"))
            self.db.execute("UPDATE notices SET state = 'deleted' WHERE user = ? AND state = 'cleared' AND item LIKE 'e%'", (user,))
        return {}
    item = r.get("item")
    if not isinstance(item, str) or not re.fullmatch(ITEM, item):
        raise Refused("Alert is not valid")
    todo = item.startswith("n:")
    if what == "snooze":
        put(self, user, item, "snoozed", whole_of(r.get("until"), "Time", self.now + 30, self.now + 90 * DAY))
        return {}
    if what == "clear":
        put(self, user, item, "cleared", 0, whole_of(r.get("count"), "Number", 0, 999999999) if todo else 0)
        return {}
    if todo and what != "restore":
        raise Refused("This goes when the work is done. It can be cleared or put off.")
    if what == "restore" and todo:
        self.db.execute("DELETE FROM notices WHERE user = ? AND item = ?", (user, item))
        return {}
    state = {"keep": "kept", "unkeep": "here", "restore": "here", "delete": "deleted"}.get(what) if isinstance(what, str) else None
    if not state:
        raise Refused("Choose what to do with it")
    put(self, user, item, state)
    return {}


# ---- What each person chose, and their devices
def settings(self):
    user = self.user["id"]
    return {"choices": choices_of(self, user), "kinds": [kind for kind in KINDS if kind != "signs" or self.owner()], "mailReady": mail_ready(self), "publicKey": public_of(self),
            "address": outside(), "devices": [dict(row) for row in self.rows("SELECT id,name,made FROM devices WHERE user = ? ORDER BY id", user)]}


def choose(self, r):
    given = r["choices"] if isinstance(r.get("choices"), dict) else {}
    email, on, keep = mail(given.get("email")), given.get("mail") is True, given.get("keep")
    if not whole(keep) or keep not in KEEPS:
        raise Refused("Choose how long they stay")
    wanted = given["kinds"] if isinstance(given.get("kinds"), list) else []
    if on and ends(self, self.user["id"]):
        raise Refused("With a temporary link, notifications cannot go to an email address")
    if on and not email:
        raise Refused("Enter the email address for your notifications")
    self.keep_pref("notify", dump({"keep": keep, "email": email, "mail": on, "own": given.get("own") is True, "kinds": [kind for kind in KINDS if kind in wanted]}))
    return settings(self)


def add_device(self, r):
    user, endpoint = self.user["id"], r.get("endpoint")
    if not isinstance(endpoint, str) or not (re.fullmatch(SERVICES, endpoint) or os.environ.get("TOTE_PUSH_TEST") == "1" and re.fullmatch(LOCAL, endpoint)):
        raise Refused("This browser gave no address for notifications")
    name, key = words(r.get("name"), "Device", 60) or "Device", secrets.token_hex(32)
    self.db.execute(f"DELETE FROM devices WHERE endpoint = ? OR NOT {LIVE}", (endpoint, self.now))
    if self.row("SELECT count(*) AS n FROM devices WHERE user = ?", user)["n"] >= DEVICES:
        raise Refused(f"Remove a device first: {DEVICES} is the most")
    self.db.execute("INSERT INTO devices (user,key,endpoint,name,made,last,ends) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (user, digest(key), endpoint, name, self.now, self.row("SELECT coalesce(max(id),0) AS n FROM outbox")["n"], ends(self, user)))
    return {"key": key, **settings(self)}


def remove_device(self, r):
    if isinstance(r.get("endpoint"), str):
        self.db.execute("DELETE FROM devices WHERE user = ? AND endpoint = ?", (self.user["id"], r["endpoint"]))
    else:
        self.db.execute("DELETE FROM devices WHERE user = ? AND id = ?", (self.user["id"], whole_of(r.get("id"), "Device", 1, 999999999)))
    return settings(self)


def test(self):
    key = f"TEST {self.user['id']}"
    if self.held(key, 10):
        raise Refused("Enough tests for now. Try again later.", 429)
    self.miss(key, 3600)
    reached = tell(self, self.user["id"], "test", "Tote notifications work", "This is how they will look.", "")
    if not reached:
        raise Refused("Turn them on for a device or by email first")
    return {"reached": reached}


def by_device(self, r):
    """What a device does by itself, with its own key: read what is new, or act on what it shows. Nothing else opens with that key."""
    key = r.get("key")
    device = self.row(f"SELECT * FROM devices WHERE key = ? AND {LIVE}", digest(key), self.now) if isinstance(key, str) and re.fullmatch("[0-9a-f]{64}", key) else None
    owner = device and self.row("SELECT * FROM users WHERE id = ? AND active = 1", device["user"])
    if not owner:
        raise Refused("This device is not known", 401)
    if r["action"] == "device.do":
        with acting(self, owner):
            return change(self, {"what": "snooze" if r.get("what") == "snooze" else "clear", "item": r.get("item"), "until": self.now + HOUR, "count": pending(self, self.mine()).get(str(r.get("item"))[2:], 0)})
    found, again = self.rows("SELECT id,item,title,body,query FROM outbox WHERE user = ? AND id > ? ORDER BY id DESC LIMIT 5", owner["id"], device["last"])[::-1], False
    if found:
        self.db.execute("UPDATE devices SET last = ? WHERE id = ?", (found[-1]["id"], device["id"]))
    else:
        found, again = self.rows("SELECT id,item,title,body,query FROM outbox WHERE user = ? ORDER BY id DESC LIMIT 1", owner["id"]), True
    return {"again": again, "notices": [{key: row[key] for key in ("item", "title", "body", "query")} for row in found]}


# ---- What goes out
def tell(self, user, item, title, body, query):
    """Leaves one notification for the phone and the email of someone, as they chose."""
    chosen, reached = choices_of(self, user), []
    if self.row(f"SELECT id FROM devices WHERE user = ? AND {LIVE} LIMIT 1", user, self.now):
        self.db.execute("DELETE FROM outbox WHERE time < ? AND state <> 'Waiting'", (self.now - 3 * DAY,))
        self.db.execute("INSERT INTO outbox (time,user,item,title,body,query,state,tries) VALUES (?, ?, ?, ?, ?, ?, 'Waiting', 0)", (self.now, user, item, title, body, query))
        reached.append("device")
    if chosen["mail"] and chosen["email"] and mail_ready(self):
        address = outside()
        link = f"\n{address}/{query}\n" if address else ""
        self.db.execute("INSERT INTO mails (time,site,number,recipient,subject,body,state,tries,changed,error) VALUES (?,?,?,?,?,?,'Waiting',0,?,'')",
                        (self.now, self.company["site"], "", chosen["email"], title, f"{body}\n{link}\n{self.company['name']}", self.now))
        reached.append("email")
    self.leaves = self.leaves or bool(reached)
    return reached


def listening(self):
    more = " OR id IN (SELECT user FROM prefs WHERE key = 'notify' AND json_extract(value,'$.mail') = 1)" if mail_ready(self) else ""
    return self.rows(f"SELECT * FROM users WHERE active = 1 AND (id IN (SELECT user FROM devices WHERE {LIVE}){more}) ORDER BY id", self.now)


def kind_of(event):
    return "queries" if event["kind"] == "query" else "discounts" if event["type"].startswith("Discount") else "orders" if event["type"] in ("Samples", "Branch order") else "invoices"


def saying(self, event):
    samples, branch, number = event["type"] == "Samples", event["type"] == "Branch order", event["number"]
    query = event["kind"] == "query"
    title = f"{event['type']}: {number}" if query else f"{party_of(self, event['party'])} orders from the head office: {number}" if branch else f"Samples on order {number}" if samples else f"{event['type']} on {'order' if event['kind'] == 'order' else 'invoice'} {number}" if event["type"].startswith("Discount") else f"Invoice {number} {event['type'].lower()}"
    site, who = self.record("sites", event["site"]), self.row("SELECT name FROM users WHERE username = ?", event["user"])
    said = (site and site["name"] or event["site"], party_of(self, event["party"]), event["amount"] and f"{grouped(event['amount'])} {event['currency']}", who and who["name"] or event["user"])
    return title, " · ".join(one for one in said if one), f"?screen={'QUERIES' if query else 'PURCHASE_ORDERS' if branch else 'ORDERS' if samples or event['kind'] == 'order' else 'INVOICES'}&number={quote(number, safe='')}"


def gather(self):
    """After each request that went well: tells who wants to know about what it did."""
    for table, item in (("events", "*events"), ("signs", "*signs")):
        last, found = self.row(f"SELECT coalesce(max(id),0) AS n FROM {table}")["n"], mark(self, 0, item)
        if found and found["count"] == last:
            continue
        put(self, 0, item, "", 0, last)
        if not found or last < found["count"]:
            continue  # The first time, or after clearing: what was there is not news
        people = listening(self)
        if not people:
            continue
        for row in self.rows(f"SELECT * FROM {table} WHERE id > ? ORDER BY id LIMIT ?", found["count"], MOST):
            for one in people:
                chosen = choices_of(self, one["id"])
                if table == "signs":
                    if not row["own"] and self.owner(one["id"]) and "signs" in chosen["kinds"]:
                        tell(self, one["id"], "n:signs", row["what"], f"{row['name'] or 'Not signed in'} · {'This computer' if row['ip'] == '127.0.0.1' else row['ip']}", "?screen=USER_LOG")
                    continue
                if kind_of(row) not in chosen["kinds"] or row["user"] == one["username"] and not chosen["own"]:
                    continue
                with acting(self, one):
                    may, values = known(self)
                    if self.row(f"SELECT id FROM events WHERE id = ? AND {may}", row["id"], *values):
                        tell(self, one["id"], f"e{row['id']}", *saying(self, row))


def tick(self):
    """Now and then, also when nobody has the app open: what was put off comes back, and what the calendar or the stock changed is told."""
    for row in self.rows("SELECT * FROM notices WHERE state = 'snoozed' AND until <= ? LIMIT ?", self.now, MOST):
        if row["item"].startswith("n:"):
            self.db.execute("DELETE FROM notices WHERE user = ? AND item = ?", (row["user"], row["item"]))
        else:
            put(self, row["user"], row["item"], "back")
        one = self.row("SELECT * FROM users WHERE id = ? AND active = 1", row["user"])
        if not one:
            continue
        if row["item"].startswith("e"):
            event = self.row("SELECT * FROM events WHERE id = ?", int(row["item"][1:]))
            if event:
                tell(self, one["id"], row["item"], *saying(self, event))
        elif row["item"] == "n:signs":
            if self.owner(one["id"]):
                tell(self, one["id"], row["item"], "Signs that someone copies the app", "You asked to be told again.", "?screen=USER_LOG")
        else:
            with acting(self, one):
                now, key = pending(self, self.mine()), row["item"][2:]
                if now[key]:
                    tell(self, one["id"], row["item"], need(self, key, now[key]), "You asked to be told again.", f"?screen={PLACE[key]}")
    for one in listening(self):
        found = mark(self, one["id"], "*checked")
        if found and found["until"] > self.now:
            continue
        put(self, one["id"], "*checked", "", self.now + HOUR)
        if "stock" not in choices_of(self, one["id"])["kinds"]:
            continue
        with acting(self, one):
            now = pending(self, self.mine())
            for key in TODO:
                was = counted(self, one["id"], "w:" + key)
                if now[key] != was:
                    put(self, one["id"], "w:" + key, "", 0, now[key])
                if now[key] > was:
                    tell(self, one["id"], "n:" + key, need(self, key, now[key]), self.company["name"], f"?screen={PLACE[key]}")


def need(self, key, count):
    if key == "expired":
        return plural(count, "batch has expired", "batches have expired")
    if key == "expiring":
        return f"{plural(count, 'batch expires', 'batches expire')} within {self.company['expiryDays']} days"
    if key == "branches":
        return plural(count, "branch order to send", "branch orders to send")
    return plural(count, "item is below its minimum stock", "items are below their minimum stock") if key == "short" else plural(count, "discount waits for approval", "discounts wait for approval")


# ---- The key that shows the services of the phone makers who sends (RFC 8292)
def key_of(self):
    kept = self.row("SELECT payload FROM pushkey")
    if kept:
        return json.loads(kept["payload"])
    made = p256.new_key()
    self.db.execute("INSERT INTO pushkey VALUES (1, ?)", (dump(made),))
    return made


def public_of(self):
    key = key_of(self)
    return urlsafe_b64encode(b"\x04" + p256.plain(key["x"]) + p256.plain(key["y"])).rstrip(b"=").decode()


def claim(self):
    """The devices to wake, taken so that no other program wakes them too."""
    ids = [row["id"] for row in self.rows("SELECT id FROM outbox WHERE state = 'Waiting' AND time > ? ORDER BY id LIMIT ?", self.now - DAY, MOST)]
    if not ids:
        return None
    these = ",".join(map(str, ids))
    devices = [dict(row) for row in self.rows(f"SELECT id,endpoint FROM devices WHERE {LIVE} AND user IN (SELECT user FROM outbox WHERE id IN ({these})) ORDER BY id", self.now)]
    self.db.execute(f"UPDATE outbox SET state = 'Sent', tries = tries + 1 WHERE id IN ({these})")
    return {"ids": ids, "devices": devices, "key": key_of(self), "publicKey": public_of(self), "from": outside()}


def settle(self, ids, gone, reached):
    """Forgets devices that are gone. What reached nobody waits for another try, three times at most."""
    for one in gone:
        self.db.execute("DELETE FROM devices WHERE id = ?", (one,))
    if not reached:
        self.db.execute(f"UPDATE outbox SET state = CASE WHEN tries < 3 THEN 'Waiting' ELSE 'Failed' END WHERE id IN ({','.join(map(str, ids))})")


from port.reports import pending  # noqa: E402  It uses what is above
