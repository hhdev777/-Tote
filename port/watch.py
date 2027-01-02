# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""The user log: who came from where, how long they had the app open, what they did, and signs that someone copies the app."""
import json
from pathlib import Path
import hashlib
import re
import os
import secrets
import time

WATCH = json.loads((Path(__file__).resolve().parents[1] / "lib/watch.json").read_text())
NETWORKS = json.loads((Path(__file__).resolve().parents[1] / "lib/networks.json").read_text())


def address_number(ip):
    """An address as a whole number, with its family (4 or 6), or None."""
    if re.fullmatch(r"\d{1,3}(\.\d{1,3}){3}", ip):
        parts = [int(x) for x in ip.split(".")]
        if any(n > 255 for n in parts):
            return None
        return 4, parts[0] * 2 ** 24 + parts[1] * 2 ** 16 + parts[2] * 256 + parts[3]
    if ":" in ip:
        half = ip.split("::")
        if len(half) > 2:
            return None
        head = half[0].split(":") if half[0] else []
        tail = (half[1].split(":") if half[1] else []) if len(half) == 2 else None
        full = head if tail is None else [*head, *["0"] * (8 - len(head) - len(tail)), *tail]
        if len(full) != 8 or any(not re.fullmatch("[0-9a-fA-F]{1,4}", p) for p in full):
            return None
        n = 0
        for p in full:
            n = n * 65536 + int(p, 16)
        return 6, n
    return None


def _block_range(block):
    ip, _, bits = block.partition("/")
    got = address_number(ip)
    if not got or not bits:
        return None
    width = 32 if got[0] == 4 else 128
    b = int(bits)
    if b < 0 or b > width:
        return None
    size = 1 << (width - b)
    start = got[1] - got[1] % size
    return got[0], start, start + size - 1


def _ranges():
    four, six = [], []
    for i in range(0, len(NETWORKS["v4"]), 2):
        four.append((NETWORKS["v4"][i], NETWORKS["v4"][i + 1]))
    for i in range(0, len(NETWORKS["v6"]), 2):
        six.append((int(NETWORKS["v6"][i]), int(NETWORKS["v6"][i + 1])))
    for block in (b.strip() for b in os.environ.get("TOTE_VPN_TEST", "").split(",") if b.strip()):
        got = _block_range(block)
        if got:
            (four if got[0] == 4 else six).append((got[1], got[2]))
    four.sort()
    six.sort()
    return four, six


_FOUR, _SIX = _ranges()


def datacenter(ip):
    """Whether an address belongs to a VPN or datacenter network. Local and private addresses never do."""
    got = address_number(ip)
    if not got:
        return False
    family, n = got
    ranges = _FOUR if family == 4 else _SIX
    import bisect
    at = bisect.bisect_right([r[0] for r in ranges], n) - 1
    return at >= 0 and n <= ranges[at][1]
OWNER = "(SELECT username FROM users ORDER BY id LIMIT 1)"
SAME, NEW, DAYS, FAST, LISTS, MOST = 90, 1800, 180, 300, 10, 5000
TOOLS, SOURCE, DID, TOLD, SIGNS = re.compile(WATCH["tools"], re.I), re.compile(WATCH["source"], re.I), WATCH["did"], WATCH["told"], WATCH["signs"]
ROBOT = re.compile(WATCH["robot"])
NOBODY_THERE = {"ip": "127.0.0.1", "agent": ""}
# What was done in a visit. Before the visit was kept with it: by the same person, from the same place, in that time
OF = "(a.visit = v.id OR a.visit = 0 AND a.username = v.username AND a.ip = v.ip AND a.time BETWEEN v.started AND v.last)"
TABLES = (
    "TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY, session TEXT NOT NULL, username TEXT NOT NULL, name TEXT NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL, started INTEGER NOT NULL, last INTEGER NOT NULL, seconds INTEGER NOT NULL, minute INTEGER NOT NULL, hits INTEGER NOT NULL)",
    "INDEX IF NOT EXISTS visits_session ON visits (session)",
    "TABLE IF NOT EXISTS acts (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, username TEXT NOT NULL, name TEXT NOT NULL, ip TEXT NOT NULL, did TEXT NOT NULL, thing TEXT NOT NULL, detail TEXT NOT NULL)",
    "INDEX IF NOT EXISTS acts_time ON acts (time)",
    "TABLE IF NOT EXISTS signs (id INTEGER PRIMARY KEY, first INTEGER NOT NULL, last INTEGER NOT NULL, what TEXT NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL, name TEXT NOT NULL, detail TEXT NOT NULL, count INTEGER NOT NULL)",
    "TABLE IF NOT EXISTS mine (id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, agent TEXT NOT NULL, name TEXT NOT NULL, made INTEGER NOT NULL)",
)


def upgrade(db):
    """Which visits are the owner's own, and which visit each thing was done in. Older databases get the columns the first time."""
    def has(table, column):
        return db.execute("SELECT 1 FROM pragma_table_info(?) WHERE name = ?", (table, column)).fetchone()

    if has("acts", "visit") and has("visits", "still"):
        return
    db.execute("BEGIN IMMEDIATE")
    try:
        if not has("acts", "visit"):
            for one in ("visits ADD COLUMN own", "signs ADD COLUMN own", "acts ADD COLUMN own", "acts ADD COLUMN visit"):
                db.execute(f"ALTER TABLE {one} INTEGER NOT NULL DEFAULT 0")
            db.execute("CREATE INDEX acts_visit ON acts (visit)")
        if not has("visits", "still"):
            for one in ("visits ADD COLUMN idle", "visits ADD COLUMN still", "mine ADD COLUMN auto"):
                db.execute(f"ALTER TABLE {one} INTEGER NOT NULL DEFAULT 0")
            # What was kept before is sorted too: the visits of Claude, and those of the owner's own login. A sign-in that was refused stays where it is
            for visit, agent in [(row[0], row[1]) for row in db.execute("SELECT id, agent FROM visits").fetchall()]:
                if ROBOT.search(agent):
                    db.execute("UPDATE visits SET own = 2 WHERE id = ?", (visit,))
                    db.execute("UPDATE acts SET own = 2 WHERE visit = ?", (visit,))
            db.execute(f"UPDATE visits SET own = 1 WHERE own = 0 AND username = {OWNER}")
            db.execute(f"UPDATE acts SET own = 1 WHERE own = 0 AND visit <> -1 AND username = {OWNER}")
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise


def digest(key):
    return hashlib.sha256(key.encode()).hexdigest()


def known(self, caller):
    return bool(caller.get("own") and self.row("SELECT 1 FROM mine WHERE key = ?", digest(caller["own"])))


def marked(self, caller):
    """Whether the owner marked this device themselves. Only then is it let in over a VPN and left out of the signs of copying: a name that a browser gives itself, or someone with the owner's password, gets neither."""
    return 1 if caller.get("own") and self.row("SELECT 1 FROM mine WHERE key = ? AND auto = 0", digest(caller["own"])) else 0


def own(self, caller):
    """Whose a request is: 2 Claude working for the owner, 1 the owner (their login, or a browser they signed in on with it), 0 everyone else."""
    return 2 if ROBOT.search(caller["agent"]) else 1 if self.user and self.owner() or known(self, caller) else 0


def remember(self, caller, auto):
    """Gives a browser the mark by which it is known again."""
    self.db.execute("DELETE FROM mine WHERE id NOT IN (SELECT id FROM mine ORDER BY auto, id DESC LIMIT 19)")
    caller["own"] = self.own_key = secrets.token_hex(32)
    self.db.execute("INSERT INTO mine (key,agent,name,made,auto) VALUES (?, ?, ?, ?, ?)", (digest(self.own_key), caller["agent"][:200], self.user["name"], self.now, auto))


def place_of(ip):
    """Where a request comes from, for counting: with the longer kind of address, one line gets very many of them that begin alike."""
    if ":" not in ip:
        return ip
    left, _, right = ip.lower().partition("::")
    first, last = left.split(":") if left else [], right.split(":") if right else []
    return ":".join(re.sub("^0+(?=.)", "", part) for part in [*first, *["0"] * max(0, 8 - len(first) - len(last)), *last][:4])


STRANGE = {}  # How often each place did something strange this minute


def flood(ip):
    """After 60 times in a minute it is known well enough, and costs no more work."""
    place, minute = place_of(ip), int(time.time() // 60)
    at, times = STRANGE.get(place, (0, 0))
    if len(STRANGE) > 5000:
        STRANGE.clear()
    STRANGE[place] = (at, times + 1) if at == minute else (minute, 1)
    return at == minute and times >= 60


def suspect(here, path, agent):
    """What is suspicious about a page asked for, or nothing. Tools count only from outside: on this computer they are the owner's own."""
    if SOURCE.search(path):
        return "Looked for the source of the app"
    return "Read by a copying tool" if not here and (not agent or TOOLS.search(agent)) else ""


def text(value):
    return str(value)[:100] if isinstance(value, (str, int, float)) and not isinstance(value, bool) else ""


def act(self, caller, did, thing="", detail="", who=None):
    # Refused at the door is in nobody's visit (-1). 0 is only what was kept before visits were
    if who and self.row("SELECT 1 AS n FROM acts WHERE username = ? AND did = ? AND ip = ? AND time > ?", who["username"], did, caller["ip"], self.now - 3600):
        return  # Once an hour is enough to know, and nobody fills the log from outside
    outside = bool(who)
    visit = {"id": -1} if who else self.row("SELECT id FROM visits WHERE session = ? AND ip = ? ORDER BY id DESC LIMIT 1", self.session, caller["ip"])
    who = who or self.user
    if did in (DID["documents.get"], TOLD["screen"]) and self.row("SELECT id FROM acts WHERE username = ? AND did = ? AND thing = ? AND detail = ? AND time > ?", who["username"], did, thing, detail, self.now - 60):
        return
    self.db.execute("INSERT INTO acts (time,username,name,ip,did,thing,detail,own,visit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", (self.now, who["username"], who["name"], caller["ip"], did, thing, detail, own(self, caller), visit["id"] if visit else 0))
    if outside:
        self.db.execute("DELETE FROM acts WHERE visit = -1 AND id NOT IN (SELECT id FROM acts WHERE visit = -1 ORDER BY id DESC LIMIT 2000)")


def sign(self, caller, what, detail):
    """Keeps one line an hour for the same thing from the same place, with how often."""
    name, ours = self.user["name"] if self.user else "", marked(self, caller)
    same = self.row("SELECT id FROM signs WHERE what = ? AND ip = ? AND name = ? AND own = ? AND first > ?", what, caller["ip"], name, ours, self.now - 3600)
    if same:
        self.db.execute("UPDATE signs SET last = ?, detail = ?, count = count + 1 WHERE id = ?", (self.now, detail[:200], same["id"]))
    elif self.row("SELECT COUNT(*) AS n FROM signs")["n"] < MOST:
        self.db.execute("INSERT INTO signs (first,last,what,ip,agent,name,detail,count,own) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)", (self.now, self.now, what, caller["ip"], caller["agent"][:200], name, detail[:200], ours))


def watched(self, r, body, session, caller):
    """After each request that went well: the time spent, and what was done."""
    self.session = session
    action, user, minute = str(r.get("action")), self.user, self.now // 60
    if (action == "boot" or action.startswith("signin")) and self.owner() and not ROBOT.search(caller["agent"]) and not known(self, caller):
        remember(self, caller, 1)
    last = self.row("SELECT * FROM visits WHERE session = ? AND ip = ? ORDER BY id DESC LIMIT 1", session, caller["ip"])
    if last and self.now - last["last"] < NEW:
        # The open page asks for news every 20 seconds. A longer silence is a closed or hidden page, and does not count
        still = r.get("idle") is True
        gap, hits = self.now - last["last"], last["hits"] + 1 if last["minute"] == minute else 1
        self.db.execute("UPDATE visits SET last = ?, seconds = seconds + ?, idle = idle + ?, still = ?, minute = ?, hits = ? WHERE id = ?", (self.now, 0 if still or gap > SAME else gap, gap if still and gap <= SAME else 0, int(still), minute, hits, last["id"]))
        if hits == FAST:
            sign(self, caller, "Reads faster than a person", f"{FAST} requests in a minute")
    else:
        self.db.execute("INSERT INTO visits (session,username,name,ip,agent,started,last,seconds,minute,hits,own) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 1, ?)", (session, user["username"], user["name"], caller["ip"], caller["agent"][:200], self.now, self.now, minute, own(self, caller)))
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


def number(value):
    return value if type(value) is int else int(value) if isinstance(value, str) and re.fullmatch("[0-9]{1,15}", value) else 0


def whose(self, visit, ours):
    """Puts a visit, and what was done in it, with the owner's own or back with the others. Nothing is ever removed."""
    self.db.execute("UPDATE visits SET own = ? WHERE id = ?", (ours, visit["id"]))
    self.db.execute(f"UPDATE acts SET own = ? WHERE id IN (SELECT a.id FROM acts a, visits v WHERE v.id = ? AND {OF})", (ours, visit["id"]))
    self.db.execute("UPDATE signs SET own = ? WHERE ip = ? AND agent = ? AND name = ? AND first <= ? AND last >= ?", (ours, visit["ip"], visit["agent"], visit["name"], visit["last"], visit["started"]))


def mine(self, r, caller):
    """The owner's own devices: what comes from them is kept, but stands apart. Earlier visits of the same device from the same place go with it."""
    self.only_owner()
    if "stop" in r:
        self.db.execute("DELETE FROM mine WHERE id = ?", (number(r["stop"]),))
        return {"moved": 0}
    if known(self, caller):
        self.db.execute("UPDATE mine SET auto = 0 WHERE key = ?", (digest(caller["own"]),))
    else:
        remember(self, caller, 0)
    before = self.rows("SELECT * FROM visits WHERE own = 0 AND ip = ? AND agent = ?", caller["ip"], caller["agent"][:200])
    for visit in before:
        whose(self, visit, 1)
    self.db.execute("UPDATE signs SET own = 1 WHERE ip = ? AND agent = ?", (caller["ip"], caller["agent"][:200]))
    return {"moved": len(before)}


def set_visit(self, r):
    self.only_owner()
    visit = self.row("SELECT * FROM visits WHERE id = ?", number(r.get("visit")))
    if visit:
        whose(self, visit, 1 if r.get("own") is True else 0)
    return {}


def log(self, r, caller):
    self.only_owner()

    def day(value, other):
        return value if isinstance(value, str) and re.fullmatch("[0-9]{4}-[0-9]{2}-[0-9]{2}", value) else other

    def within(column):
        return f"date({column},'unixepoch','localtime') BETWEEN ? AND ?"

    def found(sql, *values):
        return [dict(row) for row in self.rows(sql, *values)]

    whose = r.get("whose") if type(r.get("whose")) is int and r.get("whose") in (1, 2) else 0
    start, end, who, mine = day(r.get("from"), "0000-01-01"), day(r.get("to"), "9999-12-31"), text(r.get("user")), "(? = '' OR username = ?)" + ("" if r.get("mine") is True else f" AND own = {whose}")
    visit, apart = number(r.get("visit")), "" if r.get("mine") is True else " AND own = 0"
    return {"people": found(f"SELECT username, name, COUNT(*) AS visits, SUM(seconds) AS seconds, SUM(idle) AS idle, COUNT(DISTINCT date(started,'unixepoch','localtime')) AS days, MAX(last) AS last, COUNT(DISTINCT ip) AS places FROM visits WHERE {within('started')} AND {mine} GROUP BY username ORDER BY seconds DESC, username", start, end, who, who),
            "visits": found(f"SELECT id,username,name,ip,agent,started,last,seconds,idle,still,own,(SELECT a.did FROM acts a WHERE {OF} AND a.did IN ('Signed in','Signed in with a link') ORDER BY a.id LIMIT 1) AS way,(SELECT count(*) FROM acts a WHERE {OF}) AS steps FROM visits v WHERE {within('started')} AND {mine} ORDER BY id DESC LIMIT 500", start, end, who, who),
            "acts": found(f"SELECT a.id,a.time,a.username,a.name,a.ip,a.did,a.thing,a.detail FROM acts a, visits v WHERE v.id = ? AND {OF} ORDER BY a.id LIMIT 1000", visit) if visit else found(f"SELECT id,time,username,name,ip,did,thing,detail FROM acts WHERE {within('time')} AND {mine} ORDER BY id DESC LIMIT 1000", start, end, who, who),
            # How each one uses the app: day by day, the screens they open most, and when they were last in it, whatever the days asked for
            "daily": found(f"SELECT username, date(started,'unixepoch','localtime') AS day, SUM(seconds) AS seconds, SUM(idle) AS idle FROM visits WHERE {within('started')} AND {mine} GROUP BY username, day ORDER BY day, username", start, end, who, who),
            "screens": found(f"SELECT username, detail, COUNT(*) AS times FROM acts WHERE did = ? AND {within('time')} AND {mine} GROUP BY username, detail ORDER BY times DESC, detail, username", TOLD["screen"], start, end, who, who),
            "seen": found(f"SELECT username, MAX(last) AS last, still FROM visits WHERE {mine} GROUP BY username ORDER BY username", who, who), "now": self.now,
            "counts": found(f"SELECT own, COUNT(*) AS visits FROM visits WHERE {within('started')} AND (? = '' OR username = ?) GROUP BY own ORDER BY own", start, end, who, who),
            "signs": found(f"SELECT * FROM signs WHERE {within('last')}{apart} ORDER BY last DESC, id DESC LIMIT 200", start, end),
            "devices": found("SELECT id,agent,name,made,auto,key = ? AS this FROM mine ORDER BY id", digest(caller.get("own", "")))}


def signs(self):
    """For the bell of the owner: the signs of copying since they last opened the log."""
    self.only_owner()
    seen = self.row("SELECT value FROM prefs WHERE user = ? AND key = 'signs'", self.user["id"])
    fresh = [dict(row) for row in self.rows("SELECT id,last,what,ip,name,count FROM signs WHERE last > ? AND own = 0 ORDER BY last DESC, id DESC", int(seen["value"]) if seen else 0)]
    return {"unread": len(fresh), "signs": fresh[:3]}


def signs_seen(self):
    self.only_owner()
    self.keep_pref("signs", str(self.now))
    return {}
