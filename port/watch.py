# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""The user log: who came from where, how long they had the app open, what they did, and signs that someone copies the app."""
import json
from pathlib import Path
import re

WATCH = json.loads((Path(__file__).resolve().parents[1] / "lib/watch.json").read_text())
SAME, NEW, DAYS, FAST, LISTS, MOST = 90, 1800, 180, 300, 10, 5000
TOOLS, SOURCE, DID, TOLD, SIGNS = re.compile(WATCH["tools"], re.I), re.compile(WATCH["source"], re.I), WATCH["did"], WATCH["told"], WATCH["signs"]
NOBODY_THERE = {"ip": "127.0.0.1", "agent": ""}
TABLES = (
    "TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY, session TEXT NOT NULL, username TEXT NOT NULL, name TEXT NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL, started INTEGER NOT NULL, last INTEGER NOT NULL, seconds INTEGER NOT NULL, minute INTEGER NOT NULL, hits INTEGER NOT NULL)",
    "INDEX IF NOT EXISTS visits_session ON visits (session)",
    "TABLE IF NOT EXISTS acts (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, username TEXT NOT NULL, name TEXT NOT NULL, ip TEXT NOT NULL, did TEXT NOT NULL, thing TEXT NOT NULL, detail TEXT NOT NULL)",
    "INDEX IF NOT EXISTS acts_time ON acts (time)",
    "TABLE IF NOT EXISTS signs (id INTEGER PRIMARY KEY, first INTEGER NOT NULL, last INTEGER NOT NULL, what TEXT NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL, name TEXT NOT NULL, detail TEXT NOT NULL, count INTEGER NOT NULL)",
)


def suspect(here, path, agent):
    """What is suspicious about a page asked for, or nothing. Tools count only from outside: on this computer they are the owner's own."""
    if SOURCE.search(path):
        return "Looked for the source of the app"
    return "Read by a copying tool" if not here and (not agent or TOOLS.search(agent)) else ""


def text(value):
    return str(value)[:100] if isinstance(value, (str, int, float)) and not isinstance(value, bool) else ""


def act(self, caller, did, thing="", detail="", who=None):
    who = who or self.user
    if did in (DID["documents.get"], TOLD["screen"]) and self.row("SELECT id FROM acts WHERE username = ? AND did = ? AND thing = ? AND detail = ? AND time > ?", who["username"], did, thing, detail, self.now - 60):
        return
    self.db.execute("INSERT INTO acts (time,username,name,ip,did,thing,detail) VALUES (?, ?, ?, ?, ?, ?, ?)", (self.now, who["username"], who["name"], caller["ip"], did, thing, detail))


def sign(self, caller, what, detail):
    """Keeps one line an hour for the same thing from the same place, with how often."""
    name = self.user["name"] if self.user else ""
    same = self.row("SELECT id FROM signs WHERE what = ? AND ip = ? AND name = ? AND first > ?", what, caller["ip"], name, self.now - 3600)
    if same:
        self.db.execute("UPDATE signs SET last = ?, detail = ?, count = count + 1 WHERE id = ?", (self.now, detail[:200], same["id"]))
    elif self.row("SELECT COUNT(*) AS n FROM signs")["n"] < MOST:
        self.db.execute("INSERT INTO signs (first,last,what,ip,agent,name,detail,count) VALUES (?, ?, ?, ?, ?, ?, ?, 1)", (self.now, self.now, what, caller["ip"], caller["agent"][:200], name, detail[:200]))


def watched(self, r, body, session, caller):
    """After each request that went well: the time spent, and what was done."""
    action, user, minute = str(r.get("action")), self.user, self.now // 60
    last = self.row("SELECT * FROM visits WHERE session = ? AND ip = ? ORDER BY id DESC LIMIT 1", session, caller["ip"])
    if last and self.now - last["last"] < NEW:
        # The open page asks for news every 20 seconds. A longer silence is a closed or hidden page, and does not count
        gap, hits = self.now - last["last"], last["hits"] + 1 if last["minute"] == minute else 1
        self.db.execute("UPDATE visits SET last = ?, seconds = seconds + ?, minute = ?, hits = ? WHERE id = ?", (self.now, 0 if r.get("idle") is True or gap > SAME else gap, minute, hits, last["id"]))
        if hits == FAST:
            sign(self, caller, "Reads faster than a person", f"{FAST} requests in a minute")
    else:
        self.db.execute("INSERT INTO visits (session,username,name,ip,agent,started,last,seconds,minute,hits) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 1)", (session, user["username"], user["name"], caller["ip"], caller["agent"][:200], self.now, self.now, minute))
    if action.startswith("signin"):
        for table, column in (("visits", "last"), ("acts", "time"), ("signs", "last")):
            self.db.execute(f"DELETE FROM {table} WHERE {column} < ?", (self.now - DAYS * 86400,))
    table, _, verb = action.partition(".")
    record = r.get("record") if isinstance(r.get("record"), dict) else {}
    saved = verb == "save" and bool(record)
    did = DID.get(action) or ("Saved" if saved else "")
    if not did:
        return
    if action.startswith("links."):
        found = self.row("SELECT username FROM users WHERE id = ?", r.get("user"))
        about = found["username"] if found else None
    else:
        choices = ((body.get("document") or {}).get("number"), record.get("code"), (body.get("user") or {}).get("username") if action == "users.save" else None, r.get("number"), r.get("code"), r.get("until"))
        about = next((one for one in choices if one is not None), None)
    act(self, caller, "Changed" if action == "create" and r.get("number") else did, table if saved else text(r.get("kind")), text(about))


def told(self, r, caller):
    """What only the page can tell: a screen opened, a list downloaded, a page printed or copied."""
    what, detail = str(r.get("what")), text(r.get("detail"))
    if what not in TOLD:
        return {}
    act(self, caller, TOLD[what], "screen" if what == "screen" else "", detail)
    if what in SIGNS:
        sign(self, caller, SIGNS[what], detail)
    if what == "download" and self.row("SELECT COUNT(*) AS n FROM acts WHERE username = ? AND did = ? AND time > ?", self.user["username"], TOLD["download"], self.now - 600)["n"] >= LISTS:
        sign(self, caller, "Downloads many lists", f"{LISTS} or more in 10 minutes")
    return {}


def log(self, r):
    self.admin()

    def day(value, other):
        return value if isinstance(value, str) and re.fullmatch("[0-9]{4}-[0-9]{2}-[0-9]{2}", value) else other

    def within(column):
        return f"date({column},'unixepoch','localtime') BETWEEN ? AND ?"

    def found(sql, *values):
        return [dict(row) for row in self.rows(sql, *values)]

    start, end, who, mine = day(r.get("from"), "0000-01-01"), day(r.get("to"), "9999-12-31"), text(r.get("user")), "(? = '' OR username = ?)"
    return {"people": found(f"SELECT username, name, COUNT(*) AS visits, SUM(seconds) AS seconds, MAX(last) AS last, COUNT(DISTINCT ip) AS places FROM visits WHERE {within('started')} AND {mine} GROUP BY username ORDER BY seconds DESC, username", start, end, who, who),
            "visits": found(f"SELECT id,username,name,ip,agent,started,last,seconds FROM visits WHERE {within('started')} AND {mine} ORDER BY id DESC LIMIT 500", start, end, who, who),
            "acts": found(f"SELECT id,time,username,name,ip,did,thing,detail FROM acts WHERE {within('time')} AND {mine} ORDER BY id DESC LIMIT 1000", start, end, who, who),
            "signs": found(f"SELECT * FROM signs WHERE {within('last')} ORDER BY last DESC, id DESC LIMIT 200", start, end)}


def signs(self):
    """For the bell of an administrator: the signs of copying since they last opened the log."""
    self.admin()
    seen = self.row("SELECT value FROM prefs WHERE user = ? AND key = 'signs'", self.user["id"])
    fresh = [dict(row) for row in self.rows("SELECT id,last,what,ip,name,count FROM signs WHERE last > ? ORDER BY last DESC, id DESC", int(seen["value"]) if seen else 0)]
    return {"unread": len(fresh), "signs": fresh[:3]}


def signs_seen(self):
    self.admin()
    self.keep_pref("signs", str(self.now))
    return {}
