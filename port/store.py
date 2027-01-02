# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""The whole business logic: company, people, permissions, customers, products and the sales documents.

lib/store.ts is the same code in TypeScript, on the same database file: change both together (scripts/check-flow.mjs compares them).
"""
from base64 import b64decode
from calendar import monthrange
from datetime import date, timedelta
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time
import unicodedata

from port import watch
from port.colors import is_color, next_color

ROOT = Path(__file__).resolve().parents[1]
ACCESS = json.loads((ROOT / "lib/permissions.json").read_text("utf-8"))
LISTS = json.loads((ROOT / "lib/lists.json").read_text("utf-8"))
PROFILE = json.loads((ROOT / "lib/profile.json").read_text("utf-8"))
GROUPS, INVOICE_TERMS = PROFILE["groups"], PROFILE["invoiceTerms"]

ADMIN = "Administrator"
SESSION_SECONDS = 12 * 60 * 60
# For someone who ticks Remember me. The number of days is this app's own choice.
REMEMBER_SECONDS = 30 * 24 * 60 * 60
# Wrong passwords before Tote stops listening: for one login from one place (5 minutes), from one place for any login (10 minutes), for one
# login from anywhere (an hour), and altogether (10 minutes). The last two do not hold back a place this login was used from before.
TRIES, LOCK_SECONDS, FROM_ONE, FOR_ONE, ALTOGETHER = 5, 5 * 60, 30, 50, 200
PERMISSIONS = [f"{f['key']}.{a}" for f in ACCESS["functions"] for a in f["actions"]]
ROLES = list(ACCESS["roles"])
COUNTRIES, CURRENCIES = {c[0] for c in LISTS["countries"]}, {c[0] for c in LISTS["currencies"]}
CODE, USERNAME, ACCOUNT = r"[A-Z0-9][A-Z0-9_-]{0,19}", r"[a-z0-9][a-z0-9._-]{2,31}", r"[A-Z0-9]{1,20}"
NUMBER = r"-?[0-9]{1,15}(\.[0-9]{1,8})?"
SHORT = r"[A-Z0-9]{1,5}"
FLOW = json.loads((ROOT / "lib/kinds.json").read_text("utf-8"))
KINDS, SIDES, ACCOUNTS, TYPES = FLOW["kinds"], FLOW["sides"], FLOW["accounts"], FLOW["types"]
PREFIXES = [*((key, kind["title"]) for key, kind in KINDS.items()), ("entry", "Journal entry")]
TABLES = {"customers": "Customer", "suppliers": "Supplier", "products": "Product", "taxes": "Tax", "rules": "Tax determination", "accounts": "Account",
          "categories": "Category", "brands": "Brand", "currencies": "Currency", "sites": "Branch", "terms": "Payment term", "prices": "Price list"}
CREDITS, KEPT = ("Free", "Controlled", "Blocked"), ("Asset", "Liability", "Equity", "Income", "Expense")
OPENED = ["Bank transfer", "In the cash account"]
METHODS = ("Cash", "Bank transfer", "Card", "POS1", "POS2", "POS3", "Cheque")  # How money is received or paid. Cash goes through the cash register of the person who takes it.
LONG = 4000  # What a person's own choices on a screen may take
PREFS = {**dict.fromkeys(("ceo", "sites", "home", "dash", "rail", "cards", "pins", "map", "exec", "learn"), LONG), "tone": 20, "marks": 20000, "board": 20000, "memos": 20000, "ledger": 20000, "lists": 20000}  # What people set up for themselves, and how long it may be
LISTED = 500
COUNTED = 2000  # Lines on one stock count or price list


class Refused(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def database_path():
    return Path(os.environ.get("TOTE_DB") or Path.home() / "Library/Application Support/tote/tote.sqlite")


def outside():
    """The address Tote is open at for other places, while scripts/share.mjs runs. Otherwise it answers on this computer only."""
    try:
        found = (database_path().parent / "address.txt").read_text().strip()
    except OSError:
        return ""
    return found if re.fullmatch(r"https://[a-z0-9.-]{4,200}", found) else ""


# Amounts are whole ten-thousandths, rounded half away from zero.
UNIT = 10000
HUNDRED = 100 * UNIT


def divide(top, bottom):
    result = (abs(top) * 2 + bottom) // (2 * bottom)
    return -result if top < 0 else result


def money(value, name):
    if not isinstance(value, str) or not re.fullmatch(NUMBER, value):
        raise Refused(f"{name} must be a number")
    whole, _, part = value.replace("-", "").partition(".")
    scale = 10 ** len(part)
    size = divide((int(whole) * scale + int(part or "0")) * UNIT, scale)
    return -size if value.startswith("-") else size


def text(amount):
    return f"{'-' if amount < 0 else ''}{abs(amount) // UNIT}.{abs(amount) % UNIT:04d}"


def saved(value):
    return money(value or "0", "Amount")


def words(value, name, limit, required=False):
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise Refused(f"{name} must be text")
    clean = value.strip()
    if required and not clean:
        raise Refused(f"{name} is required")
    if len(clean) > limit:
        raise Refused(f"{name} can have at most {limit} characters")
    return clean


def phone(value, name="Phone"):
    """A phone number: 10 digits. The 0 in front is not kept, and spaces, dots, dashes and brackets are not either."""
    given = words(value, name, 40)
    clean = re.sub(r"[ ().-]", "", given).removeprefix("0")
    if given and not re.fullmatch(r"[1-9][0-9]{9}", clean):
        raise Refused(f"{name} must have 10 digits, without the 0 in front, such as 9099000000")
    return clean


def mail(value):
    clean = words(value, "Email", 120)
    if clean and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", clean):
        raise Refused("Email is not valid")
    return clean


def code(value, name):
    clean = words(value, name, 20, True).upper()
    if not re.fullmatch(CODE, clean):
        raise Refused(f"{name} can have letters, digits, - and _ only")
    return clean


def obj(value, name):
    if not isinstance(value, dict):
        raise Refused(f"{name} is missing")
    return value


def count(value, name, low, high):
    clean = str(value).strip() if isinstance(value, str) or whole(value) else ""
    if not re.fullmatch(r"[0-9]{1,9}", clean) or not low <= int(clean) <= high:
        raise Refused(f"{name} must be a whole number from {low} to {high}")
    return int(clean)


def whole(value):
    return isinstance(value, int) and not isinstance(value, bool)


def dump(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def scrypt(password, salt):
    return hashlib.scrypt(unicodedata.normalize("NFC", password).encode("utf-8", "replace"), salt=salt, n=32768, r=8, p=3, maxmem=64 * 1024 * 1024, dklen=32)


def hash_password(password):
    salt = secrets.token_bytes(16)
    return f"scrypt${salt.hex()}${scrypt(password, salt).hex()}"


def matches(password, stored):
    _, salt, wanted = stored.split("$")
    return hmac.compare_digest(scrypt(password, bytes.fromhex(salt)), bytes.fromhex(wanted))


NOBODY = f"scrypt${'0' * 32}${'0' * 64}"  # Checked for an unknown name, so it takes as long as a known one


def new_password(value):
    if not isinstance(value, str) or len(value) < 10:
        raise Refused("The password needs at least 10 characters")
    if len(value) > 200:
        raise Refused("The password can have at most 200 characters")
    return hash_password(value)


def logo_of(value):
    if value is None or value == "":
        return ""
    wrong = "The logo must be a PNG, JPEG or WebP picture of at most 300 KB"
    found = re.fullmatch(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})", value) if isinstance(value, str) and len(value) <= 420000 else None
    if not found:
        raise Refused(wrong)
    try:
        data = b64decode(found[2] + "=" * (-len(found[2]) % 4))
    except ValueError:
        raise Refused(wrong) from None
    right = {"png": data.startswith(b"\x89PNG\r\n\x1a\n"), "jpeg": data.startswith(b"\xff\xd8\xff"),
             "webp": data.startswith(b"RIFF") and data[8:12] == b"WEBP"}[found[1]]
    if not right or len(data) > 300 * 1024:
        raise Refused(wrong)
    return value


def mail_of(given):
    """How the app sends email. The password is never kept here: it is read from TOTE_MAIL_PASSWORD."""
    on = given.get("on") is True
    host, sender = words(given.get("host"), "Mail server", 200, on), mail(given.get("from"))
    copy = [mail(one) for one in re.split(r"[\s,;]+", words(given.get("copy"), "Send to", 500)) if one]
    customers, people, security = given.get("customers") is True, given.get("people") is True, given.get("security") or "STARTTLS"
    if host and not re.fullmatch(r"[A-Za-z0-9.-]+", host):
        raise Refused("Mail server is not valid")
    if security not in ("STARTTLS", "TLS", "None"):
        raise Refused("Choose how the mail server is secured")
    if on and not sender:
        raise Refused("Enter the email address the emails come from")
    if on and not copy and not customers and not people:
        raise Refused("Choose who gets the emails")
    if len(copy) > 10:
        raise Refused("Enter at most 10 addresses")
    return {"on": on, "host": host, "port": count(given.get("port") or "587", "Mail port", 1, 65535), "security": security, "user": words(given.get("user"), "Mail user", 200), "from": sender, "copy": ", ".join(copy), "customers": customers, "people": people}


def company_of(given):
    country, currency = words(given.get("country"), "Country", 2, True), words(given.get("currency"), "Currency", 3, True)
    start = words(given.get("fiscalYearStart"), "Fiscal year start", 5, True)
    if country not in COUNTRIES:
        raise Refused("Choose a country from the list")
    if currency not in CURRENCIES:
        raise Refused("Choose a currency from the list")
    day, month = map(int, start.split("/")) if re.fullmatch(r"[0-9]{2}/[0-9]{2}", start) else (0, 0)
    if not 1 <= month <= 12 or not 1 <= day <= (31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)[month - 1]:
        raise Refused("Fiscal year start must be a day and month, such as DD/MM")
    site = words(given.get("site"), "Site code", 5, True).upper()
    if not re.fullmatch(SHORT, site):
        raise Refused("Site code can have 1 to 5 letters or digits")
    prefixes, wanted = {}, obj(given.get("prefixes"), "Number prefixes")
    for key, name in PREFIXES:
        later = KINDS[key]["example"] if key in KINDS and KINDS[key].get("later") else None  # A profile from before these documents has no prefix for them
        prefixes[key] = words(wanted.get(key) or later, f"{name} prefix", 5, True).upper()
        if not re.fullmatch(SHORT, prefixes[key]):
            raise Refused(f"{name} prefix can have 1 to 5 letters or digits")
    if len(set(prefixes.values())) != len(PREFIXES):
        raise Refused("Every number prefix must be different")

    def account(key, name):
        clean = words(given.get(key), name, 20).upper()
        if clean and not re.fullmatch(ACCOUNT, clean):
            raise Refused(f"{name} can have letters and digits only")
        return clean

    return {
        "name": words(given.get("name"), "Company name", 80, True), "legalName": words(given.get("legalName"), "Legal name", 120, True),
        "logo": logo_of(given.get("logo")), "address": words(given.get("address"), "Address", 300), "phone": phone(given.get("phone")),
        "email": mail(given.get("email")), "registrationNumber": words(given.get("registrationNumber"), "Registration number", 40),
        "taxNumber": words(given.get("taxNumber"), "Tax number", 40), "website": words(given.get("website"), "Website", 120), "installPhone": phone(given.get("installPhone"), "Phone for installation"),
        "deliveryPhone": phone(given.get("deliveryPhone"), "Phone for delivery"), "supportPhone": phone(given.get("supportPhone"), "Phone for complaints"), "invoiceTerms": words(given["invoiceTerms"], "Text at the foot of invoices", 1000) if "invoiceTerms" in given else INVOICE_TERMS, "country": country, "currency": currency, "fiscalYearStart": start, "site": site,
        "headOffice": words(given.get("headOffice"), "Head office", 5).upper(), "siteName": words(given.get("siteName"), "Site name", 80, True), "prefixes": prefixes, "posting": BY_HAND if given.get("posting") == BY_HAND else AT_ONCE, "expiryDays": count(given.get("expiryDays") or "90", "Days of warning before expiry", 1, 3650),
        **{key: account(key, name) for key, name in ACCOUNTS.items()}, "mail": mail_of(obj(given.get("mail") or {}, "Email")),
    }


def allowed(role, permission):
    """What is saved is changed and deleted only by those who manage a branch, whatever else a person was given."""
    key, action = permission.split(".")
    rule = ACCESS["managers"]
    return role in rule["roles"] or action not in rule["actions"] or key in rule["except"]


def permissions_of(role, given):
    if role == ADMIN:
        return []
    if not isinstance(given, list) or any(not isinstance(p, str) or p not in PERMISSIONS for p in given):
        raise Refused("Unknown permission")
    wanted = {*given, *(p.split(".")[0] + ".view" for p in given if p != "invoices.create")}  # What someone may make they may also see. Of invoices only their own, as with all of them come the sales figures
    return [p for p in PERMISSIONS if p in wanted and allowed(role, p)]


def person(row):
    return {"id": row["id"], "username": row["username"], "name": row["name"], "role": row["role"],
            "permissions": [one for one in json.loads(row["permissions"]) if allowed(row["role"], one)], "sites": json.loads(row["sites"]), "active": bool(row["active"])}


NORMAL, DIRECT, BRANCH = "Normal", "Direct invoicing", "Head office"
# Deliveries are validated and invoices posted as they are made, unless the company does it by hand
AT_ONCE, BY_HAND, CASH_SALE, CREDIT_SALE = "At once", "By hand", "Cashier", "Branch customer receipt"
# The orders a cashier sees, in the words of the database. One from before there were two types follows its customer
AT_TILL = f"coalesce(json_extract(payload,'$.channel'),(SELECT CASE WHEN coalesce(json_extract(customers.payload,'$.limit'),'0.0000') = '0.0000' THEN '{CASH_SALE}' ELSE '{CREDIT_SALE}' END FROM customers WHERE code = documents.customer)) = '{CASH_SALE}'"
TRACED = {"party": "BP", "date": "Date", "reference": "Reference", "valid": "Validity date", "channel": "Order type", "category": "Category", "terms": "Payment term", "currency": "Currency", "net": "Amount - tax", "tax": "Tax", "total": "Amount + tax"}
TRACED_LINE = {"product": "product", "pack": "unit", "quantity": "quantity", "grossPrice": "gross price", "discount": "discount %", "sample": "sample"}


def waits(d):
    """An order or invoice whose discount waits for approval."""
    return (d.get("askedDiscount") or {}).get("state") == "Waiting"


def ten_of(main):
    """The numbers of the ten a main account starts: 1001 to 1009 for 1000. None when it does not end in a number."""
    return [main[:-1] + str(n) for n in range(int(main[-1]) + 1, 10)] if main[-1] in "0123456789" else None


def flow_of(d):
    """What a payment or expense does to the money of the company, in its own currency: above 0 it comes in."""
    return own(saved(d["amount"]), d["rate"]) * (1 if (d["kind"] == "payment") == (not d.get("refund")) else -1)


def figure(value, least=2):
    """1234.5000 as 1,234.50"""
    whole, part = value.split(".")
    cut = part.rstrip("0").ljust(least, "0")
    return f"{int(whole):,}" + (f".{cut}" if cut else "")


def add(record, key, amount):
    record[key] = text(saved(record[key]) + amount)


def priced(line, quantity):
    """A line for this quantity. Its tax is worked out and rounded on the line, which is this app's own choice."""
    amount = divide(saved(line["netPrice"]) * quantity, UNIT)
    return {**{key: value for key, value in line.items() if key != "delivered"}, "quantity": text(quantity), "amount": text(amount), "taxAmount": text(divide(amount * saved(line["rate"]), HUNDRED))}


def sums(lines):
    net, tax = (sum(saved(line[key]) for line in lines) for key in ("amount", "taxAmount"))
    return {"net": text(net), "tax": text(tax), "total": text(net + tax)}


def worth(line, quantity):
    return saved(sums([priced(line, quantity)])["total"])


def pieces(line, quantity, at="Line"):
    """A quantity of boxes or units, in the units the stock is kept in."""
    size = line["size"]
    if size > 1 and quantity * size % UNIT:
        raise Refused(f"{at}: {text(quantity)} {line['unit']} is not a whole number of units")
    return quantity * size


def own(amount, rate):
    """An amount in the company's currency, at the rate its document keeps."""
    return divide(amount * saved(rate), UNIT)


def date_of(value, name, required=False):
    """A date written as 2026-01-31."""
    clean = words(value, name, 10, required)
    try:
        if clean and not (re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", clean) and clean >= "1900" and date.fromisoformat(clean)):
            raise ValueError
    except ValueError:
        raise Refused(f"{name} is not a date") from None
    return clean


def day(value):
    """The date of a document: today unless another is typed, and never later."""
    found = date_of(value, "Date") or today()
    if found > today():
        raise Refused("The date cannot be later than today")
    return found


def today():
    return date.today().isoformat()


def moved_on(value, months):
    """The same day some months later, or the last day of a shorter month."""
    year, month = divmod(value.year * 12 + value.month - 1 + months, 12)
    return date(year, month + 1, min(value.day, monthrange(year, month + 1)[1]))


def due_of(value, term):
    """When an invoice is due: first the end of its month if asked for, then the months, then the days."""
    if not term:
        return value
    found = date.fromisoformat(value)
    if term["end"]:
        found = found.replace(day=monthrange(found.year, found.month)[1])
    return (moved_on(found, term["months"]) + timedelta(days=term["days"])).isoformat()


# Kept with a colour of its own. A region is what its branches say, so its colour is on each of them.
COLORED = {"sites": lambda row: row.get("region") or "", "categories": lambda row: row["code"], "brands": lambda row: row["code"]}
HOLDERS = {"rules": "taxes", "categories": "products", "brands": "products", "terms": "credit"}  # Tables that share a permission


def marks(values):
    return ",".join("?" * len(values)) or "NULL"


# What the documents leave behind. The rest is set up once: products, customers, prices, users.
CLEARED = ("documents", "movements", "stock", "costs", "sales", "entries", "events", "changes", "counters", "counting", "periods", "mails", "queries", "notices", "outbox")


class Store:
    def __init__(self, path=None):
        self.path = Path(path or database_path())
        self.leaves = False  # Whether something waits to be sent (port/push.py)
        self.own_key = ""  # What marks this device as one of the owner's

    def handle(self, request, token="", caller=watch.NOBODY_THERE):
        """Carry out one request and give (status, body, token). Everything it changes is kept, or nothing."""
        def refused(one, error):
            if one.guessed:
                one.miss(one.guessed, LOCK_SECONDS, True)
            if error.status == 403 and one.user and not one.looks:
                watch.act(one, caller, "Was refused", "", str(request.get("action"))[:100])
        return self.within(lambda one: one.run(obj(request, "Request"), token, caller), refused)

    def strange(self, caller, what, detail):
        """A sign that someone copies the app, before anyone signed in."""
        if watch.flood(caller["ip"]):
            return
        def work(one):
            if one.company:
                watch.sign(one, caller, what, detail)
            return 200, {}, None
        if self.path.exists():
            self.within(work)

    def quiet(self, work):
        """Work of the app itself, for nobody in particular. Nothing happens before there is a company."""
        def run(one):
            if one.company:
                work(one)
            return 200, {}, None
        if self.path.exists():
            self.within(run)

    def clock(self):
        """What the clock brings. Tells whether anything waits to be sent."""
        waits = []

        def work(one):
            notices.tick(one)
            notices.gather(one)
            waits.append(one.leaves or bool(one.row("SELECT 1 AS n FROM outbox WHERE state = 'Waiting' LIMIT 1")))
        self.quiet(work)
        return any(waits)

    def within(self, work, refused=lambda one, error: None):
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        db = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        db.row_factory = sqlite3.Row
        try:
            db.execute("PRAGMA journal_mode=WAL")
            for table in (
                "company (id INTEGER PRIMARY KEY CHECK (id = 1), payload TEXT NOT NULL)",
                "users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL, permissions TEXT NOT NULL, sites TEXT NOT NULL, active INTEGER NOT NULL, password TEXT NOT NULL)",
                "sessions (token TEXT PRIMARY KEY, user INTEGER NOT NULL, expires INTEGER NOT NULL)",
                "links (user INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE, made INTEGER NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL)",
                "failures (username TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL)",
                *(f"{name} (code TEXT PRIMARY KEY, payload TEXT NOT NULL)" for name in TABLES),
                "movements (id INTEGER PRIMARY KEY, date TEXT NOT NULL, product TEXT NOT NULL, quantity TEXT NOT NULL, before TEXT NOT NULL, after TEXT NOT NULL, type TEXT NOT NULL, document TEXT NOT NULL, line INTEGER NOT NULL, party TEXT NOT NULL, user TEXT NOT NULL, site TEXT NOT NULL, lot TEXT NOT NULL, expiry TEXT NOT NULL)",
                "stock (product TEXT NOT NULL, site TEXT NOT NULL, lot TEXT NOT NULL, expiry TEXT NOT NULL, quantity INTEGER NOT NULL, PRIMARY KEY (product, site, lot))",
                "costs (product TEXT NOT NULL, site TEXT NOT NULL, cost INTEGER NOT NULL, PRIMARY KEY (product, site))",
                "sales (number TEXT NOT NULL, line INTEGER NOT NULL, kind TEXT NOT NULL, date TEXT NOT NULL, site TEXT NOT NULL, product TEXT NOT NULL, customer TEXT NOT NULL, quantity INTEGER NOT NULL, net INTEGER NOT NULL, cost INTEGER NOT NULL, PRIMARY KEY (number, line))",
                "events (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, date TEXT NOT NULL, site TEXT NOT NULL, type TEXT NOT NULL, kind TEXT NOT NULL, number TEXT NOT NULL, party TEXT NOT NULL, amount TEXT NOT NULL, currency TEXT NOT NULL, user TEXT NOT NULL, person TEXT NOT NULL)",
                "changes (event INTEGER PRIMARY KEY, details TEXT NOT NULL)",
                "prefs (user INTEGER NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (user, key))",
                "counters (kind TEXT PRIMARY KEY, next INTEGER NOT NULL)",
                "counting (product TEXT NOT NULL, site TEXT NOT NULL, number TEXT NOT NULL, PRIMARY KEY (product, site))",
                "periods (until TEXT PRIMARY KEY, start TEXT NOT NULL, user TEXT NOT NULL, date TEXT NOT NULL)",
                "documents (id INTEGER PRIMARY KEY, number TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, customer TEXT NOT NULL, site TEXT NOT NULL, date TEXT NOT NULL, payload TEXT NOT NULL)",
                "mails (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, site TEXT NOT NULL, number TEXT NOT NULL, recipient TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL, tries INTEGER NOT NULL, changed INTEGER NOT NULL, error TEXT NOT NULL)",
                          "entries (id INTEGER PRIMARY KEY, number TEXT NOT NULL, line INTEGER NOT NULL, date TEXT NOT NULL, account TEXT NOT NULL, customer TEXT NOT NULL, debit TEXT NOT NULL, credit TEXT NOT NULL, currency TEXT NOT NULL, description TEXT NOT NULL, source TEXT NOT NULL, site TEXT NOT NULL, UNIQUE (number, line))",
            ):
                db.execute(f"CREATE TABLE IF NOT EXISTS {table}")
            db.execute("CREATE INDEX IF NOT EXISTS sales_date ON sales (date)")
            db.execute(f"CREATE TABLE IF NOT EXISTS {QUERY_TABLE}")
            for one in notices.TABLES:
                db.execute(f"CREATE TABLE IF NOT EXISTS {one}")
            for one in watch.TABLES:
                db.execute(f"CREATE {one}")
            watch.upgrade(db)
            db.execute("BEGIN IMMEDIATE")
            one = Request(db, int(time.time()), self.path)
            try:
                reply = work(one)
                db.execute("ROLLBACK" if one.looks else "COMMIT")
                self.leaves, self.own_key = one.leaves, one.own_key
                return reply
            except Refused as error:
                db.execute("ROLLBACK")
                refused(one, error)
                return error.status, {"error": str(error)}, None
            except BaseException:
                db.execute("ROLLBACK")
                raise
        finally:
            db.close()


class Request:
    def __init__(self, db, now, path):
        self.db, self.now, self.path, self.user, self.leaves = db, now, path, None, False  # leaves: something was left for the phone or email of someone
        self.guessed = ""  # Whose wrong password is to be counted, although nothing else of the request is kept
        self.looks = False  # An administrator looks at someone's account: nothing is kept, not even in the user log
        self.session, self.own_key = "", ""  # The digest of the session, for the user log; and what a device gets that becomes one of the owner's
        company = self.stored("SELECT payload FROM company")
        self.company = company and {"cashAccount": "", "posAccount": "", "website": "", "installPhone": "", "deliveryPhone": "", "supportPhone": "", "invoiceTerms": INVOICE_TERMS, **company}  # A company from before the cash registers has no cash account

    def row(self, sql, *values):
        return self.db.execute(sql, values).fetchone()

    def rows(self, sql, *values):
        return self.db.execute(sql, values).fetchall()

    def stored(self, sql, *values):
        found = self.row(sql, *values)
        return json.loads(found["payload"]) if found else None

    def held(self, key, limit):
        """Whether this was got wrong too often."""
        found = self.row("SELECT count,until FROM failures WHERE username = ?", key)
        return bool(found) and found["until"] > self.now and found["count"] >= limit

    def miss(self, key, seconds, last=False):
        """Counts once more, for so many seconds from the first time, or from the last. A login is in small letters, so it is never one of these keys."""
        self.db.execute("DELETE FROM failures WHERE until <= ?", (self.now,))
        self.db.execute(f"INSERT INTO failures VALUES (?, 1, ?) ON CONFLICT(username) DO UPDATE SET count = count + 1{', until = excluded.until' if last else ''}", (key, self.now + seconds))

    def prove(self, given, wrong):
        """The own password, asked for again before something that matters."""
        user = self.user["id"]
        key = f"PW {user}"
        if self.held(key, TRIES):
            raise Refused("Too many wrong passwords. Try again in 5 minutes.", 429)
        if not isinstance(given, str) or not matches(given[:1000], self.row("SELECT password FROM users WHERE id = ?", user)["password"]):
            self.guessed = key
            raise Refused(wrong)

    def run(self, r, token, caller):
        self.session = digest(token) if token else ""
        # Who is signed in already, and what a phone asks for its notifications, is turned away over a VPN like a sign-in. The session stays, for when it is off
        if r.get("action") not in ("signin", "signin.link", "signout"):
            self.user = self.signed_in(token) if token else None
            shut = (self.user or r.get("action") in ("device.read", "device.do")) and self.over_vpn(caller, self.user["username"] if self.user else "", "Blocked Tote over a VPN")
            if shut:
                return shut
            self.user = None
        if "as" in r:
            return self.look(r, token)
        reply, action = self.answer(r, token, caller), r.get("action")
        status, body, fresh = reply
        if status != 200 and action in ("signin", "signin.link"):
            # An unknown name is not kept: it may be a password typed in the wrong place
            who = self.row("SELECT username,name FROM users WHERE username = ?", r["username"].strip().lower()[:100]) if action == "signin" and isinstance(r.get("username"), str) else None
            if status != 429:
                watch.act(self, caller, "Sign-in refused" if action == "signin" else "Link refused", "", "", who or {"username": "", "name": "Unknown"})
            if status == 429:
                watch.sign(self, caller, "Guesses passwords", who["username"] if who else "")
        elif status == 200 and self.user and not (action == "clear" and r.get("what") == "all"):
            watch.watched(self, r, body, digest(fresh or token), caller)
        if status == 200 and self.company and not (action == "clear" and r.get("what") == "all"):
            notices.gather(self)
            if action == "alerts":
                notices.tick(self)
        return reply

    def look(self, r, token):
        """What this person sees, shown to an administrator. Only what reads is answered."""
        action = str(r.get("action"))
        self.user = self.signed_in(token) if token else None
        if not self.company or not self.user:
            if action == "boot":
                return 200, self.boot(), None
            raise Refused("Sign in first", 401)
        self.admin()
        found = self.row("SELECT * FROM users WHERE username = ?", r["as"]) if isinstance(r["as"], str) else None
        if not found:
            raise Refused("This user does not exist", 404)
        if found["role"] == ADMIN:
            raise Refused("An administrator sees everything already")
        self.looks, self.user = True, person(found)
        if action == "boot":
            return 200, {**self.boot(), "looking": True}, None
        if action in watch.WATCH["still"]:
            return 200, {}, None
        if action not in watch.WATCH["looks"] and not (action.endswith(".list") and action[:-5] in TABLES):
            raise Refused("You are only looking at this account. Nothing can be changed here.", 403)
        return 200, self.work(action, r, token), None

    def answer(self, r, token, caller):
        action = r.get("action")
        if token:
            self.user = self.signed_in(token)
        if action == "boot":
            return 200, self.boot(), None
        if action == "setup":
            if caller["ip"] != "127.0.0.1":
                raise Refused("The company is created on the computer Tote runs on", 403)
            return self.setup(r)
        if not self.company:
            raise Refused("Create the company first", 409)
        if action == "signin":
            return self.sign_in(r, caller)
        if action == "signin.link":
            return self.by_link(r, caller)
        if action == "signout":
            self.db.execute("DELETE FROM sessions WHERE token = ?", (digest(token),))
            return 200, {}, ""
        if action in ("device.read", "device.do"):
            self.user = None
            return 200, notices.by_device(self, r), None
        if not self.user:
            raise Refused("Sign in first", 401)
        if action == "clear":
            return self.clear(r, caller)
        if action == "log.note":
            return 200, watch.told(self, r, caller), None
        if action == "log.list":
            return 200, watch.log(self, r, caller), None
        if action == "log.mine":
            return 200, watch.mine(self, r, caller), None
        return 200, self.work(action, r, token), None

    def work(self, action, r, token):
        if action == "password.change":
            return self.change_password(r, token)
        if action == "company.get":
            self.admin()
            return {"company": self.company}
        if action == "accounts.renumber":
            return self.renumber(r)
        if action == "company.save":
            self.admin()
            return self.save_company(obj(r.get("company"), "Company"))
        if action == "users.list":
            self.admin()
            return {"users": [{**person(row), **({"owner": True} if self.owner(row["id"]) else {})} for row in self.rows("SELECT * FROM users ORDER BY id")]}
        if action == "log.visit":
            return watch.set_visit(self, r)
        if action == "signs.list":
            return watch.signs(self)
        if action == "signs.seen":
            return watch.signs_seen(self)
        if action == "links.list":
            self.admin()
            return self.links()
        if action == "links.make":
            self.admin()
            return self.make_link(r)
        if action == "links.stop":
            self.admin()
            if whole(r.get("user")) and self.owner(r.get("user")) and not self.owner():
                raise Refused("This is the account of the developer of Tote. Only the developer can change it", 403)
            self.stop_link(self.find(r.get("user"))["id"])
            return {}
        if action == "users.save":
            self.admin()
            return self.save_user(obj(r.get("user"), "User"), token)
        if action == "documents.list":
            return self.list(r)
        if action == "documents.printed":
            self.need("deliveries.create")
            return {"document": self.printed(r.get("number"))}
        if action == "documents.history":
            return self.history(r)
        if action == "documents.get":
            self.seeing(r.get('kind'))
            document = self.load(r.get("number"), r["kind"])
            self.mine_only(document)
            if r["kind"] == "order":
                self.at_till(document)
            shown = self.named(document)
            if shown.get("lines"):
                shown = {**shown, "lines": [{**line, "base": (self.record("products", line["product"]) or {}).get("unit") or line.get("unit"),
                                              **({"group": self.group_of(line["product"])} if r.get("kind") == "porder" else {})} for line in shown["lines"]]}
            if r["kind"] == "order":
                shown = {**shown, "channel": self.channel_of(document)}
            return {"document": shown, **({"released": self.released(document)} if r["kind"] == "order" else {}), **({"moves": self.through(document)} if r["kind"] == "register" else self.around(document))}
        if action == "choices":
            return self.choices(r.get("kind"), r)
        if action == "create":
            self.need(f"{self.kind(r.get('kind'))['key']}.{'modify' if r.get('number') else 'create'}")
            document = self.create(r["kind"], r)
            return {"document": document, "warning": self.over(document["party"])} if r["kind"] == "order" else {"document": document}
        if action == "validate" and r.get("kind") == "count":
            self.need("counts.validate")
            return {"document": self.count_done(r.get("number"))}
        if action == "release":
            self.need("counts.modify")
            return {"document": self.release(r.get("number"))}
        if action in ("periods.list", "periods.close", "periods.open"):
            self.need(f"periods.{'view' if action == 'periods.list' else 'validate'}")
            return {"periods.list": self.periods, "periods.close": self.close_period, "periods.open": self.open_period}[action](r)
        if action == "validate":
            self.need("deliveries.validate")
            return {"document": self.validate(r.get("number"))}
        if action == "close":
            kind = self.kind(r.get("kind"))
            if r["kind"] == "register":
                self.need("registers.view")
                return {"document": self.till_done(r)}
            if kind["role"] != "order" and r["kind"] != "request":
                raise Refused("Only an order can be closed")
            self.need(f"{kind['key']}.modify")
            return {"document": self.close(r["kind"], r.get("number"))}
        if action == "post":
            self.need(f"{self.kind(r.get('kind'))['key']}.post")
            if r["kind"] == "payment":
                alone(self.load(r.get("number"), "payment"))
            return {"document": self.post_document(r["kind"], r.get("number"))}
        if action == "delete":
            self.need(f"{self.kind(r.get('kind'))['key']}.delete")
            if r["kind"] == "payment":
                alone(self.load(r.get("number"), "payment"))
            return self.remove(r["kind"], r.get("number"))
        if action in ("discount.ask", "discount.decide"):
            self.need(f"discounts.{'create' if action == 'discount.ask' else 'validate'}")
            return {"document": self.ask(r) if action == "discount.ask" else self.decide(r)}
        if action == "prefs.save":
            return self.prefer(r)
        if action in NOTICES:
            return NOTICES[action](self, r)
        if action == "rates.look":
            self.need("currencies.modify")
            return self.rate_codes()
        if action == "rates.today":
            self.need("currencies.modify")
            return self.rate_today(r)
        if action == "mails.list":
            return self.mails(r)
        if action == "mails.retry":
            self.admin()
            self.db.execute("UPDATE mails SET state = 'Waiting', tries = 0, error = '' WHERE id = ? AND state <> 'Sent'", (count(str(r.get("id")), "Email", 1, 999999999),))
            return {}
        if action == "mails.test":
            self.admin()
            return self.mail_test()
        if action in BANK:
            return BANK[action](self, r)
        if action in QUERIES:
            return QUERIES[action](self, r)
        if action in FIGURES:
            return FIGURES[action](self, r)
        if action in REPORTS:
            return REPORTS[action](self, r)
        if action in ("movements.list", "entries.list", "balances"):
            return {"movements.list": self.movements, "entries.list": self.entries, "balances": self.balances}[action](r)
        if action == "journal":
            self.need("entries.create")
            return self.journal(r)
        table, _, verb = action.partition(".") if isinstance(action, str) else ("", "", "")
        if table in TABLES and verb in ("list", "save"):
            if table == "sites":
                self.admin()
            elif action != "terms.list" or not self.can("customers.view") and not self.can("suppliers.view"):  # Chosen on a customer or supplier
                self.need(f"{HOLDERS.get(table, table)}.{'view' if verb == 'list' else 'create' if r.get('isNew') is True else 'modify'}")
            return {table: [self.typed_account(row) for row in self.all(table)] if table == "accounts" else self.all(table)} if verb == "list" else self.save_record(table, obj(r.get("record"), TABLES[table]), r.get("isNew") is True)
        raise Refused("Unknown action", 404)

    # Branches
    def mine(self):
        """The branches this person may work in."""
        every = [site["code"] for site in self.all("sites")]
        return every if self.user["role"] == ADMIN else [site for site in every if site in self.user["sites"]]

    def scope(self, r):
        """The branches asked for, or all of one's own."""
        wanted, mine = r.get("sites"), self.mine()
        if wanted is None or wanted == []:
            return mine
        if not isinstance(wanted, list) or any(site not in mine for site in wanted):
            raise Refused("You have no access to this branch", 403)
        return [site for site in mine if site in wanted]

    def place(self, r):
        """The branch of a new document."""
        mine, wanted = self.mine(), r.get("site")
        if not wanted:
            wanted = self.company["site"] if self.company["site"] in mine else mine[0] if mine else ""
        if wanted not in mine:
            raise Refused("You have no access to this branch", 403)
        if not self.record("sites", wanted)["active"]:
            raise Refused(f"Branch {wanted} is not active")
        return wanted

    # People
    def can(self, permission):
        return bool(self.user) and (self.user["role"] == ADMIN or permission in self.user["permissions"])

    def need(self, permission):
        if permission not in PERMISSIONS:
            raise Refused("This is not possible here")
        if not self.can(permission):
            raise Refused("You are not authorised to do this. Ask an administrator for access.", 403)

    def admin(self):
        if self.user["role"] != ADMIN:
            raise Refused("Only an administrator can do this", 403)

    def owner(self, user=None):
        """Whose Tote this is: the login the company was created with. Nobody else sees the user log or the signs of copying, or changes anything of that login."""
        return bool(self.row("SELECT 1 AS n FROM users WHERE id = ? AND role = ? AND id = (SELECT MIN(id) FROM users)", self.user["id"] if user is None else user, ADMIN))

    def only_owner(self):
        self.admin()
        if not self.owner():
            raise Refused("Only the owner can do this", 403)

    def signed_in(self, token):
        found = self.row("SELECT users.* FROM sessions JOIN users ON users.id = sessions.user WHERE token = ? AND expires > ? AND active = 1", digest(token), self.now)
        return person(found) if found else None

    def open(self, user, seconds=SESSION_SECONDS):
        self.db.execute("DELETE FROM sessions WHERE expires <= ?", (self.now,))
        token = secrets.token_hex(32)
        self.db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (digest(token), user, self.now + seconds))
        return token

    def boot(self):
        if not self.company:
            return {"state": "setup"}
        part = lambda *keys: {key: self.company[key] for key in keys}
        if not self.user:
            return {"state": "signin", "company": part("name", "logo")}
        return {"state": "ready", "company": part("name", "logo", "currency", "site", "siteName", "legalName", "address", "phone", "email", "registrationNumber", "taxNumber", "website", "installPhone", "deliveryPhone", "supportPhone", "invoiceTerms", "customerAccount", "supplierAccount", "bankAccount", "posAccount", "cashAccount", "expiryDays", "fiscalYearStart") | {"posting": self.company.get("posting") or AT_ONCE, "headOffice": self.company.get("headOffice") or "", "headOfficeName": (self.record("sites", self.company.get("headOffice") or "") or {}).get("name", "")}, "user": self.user,
                "sites": [{**{key: site[key] for key in ("code", "name", "region", "active")}, "address": site.get("address") or "", "phone": site.get("phone") or ""} for site in self.all("sites") if site["code"] in self.mine()],
                "colors": self.colors(self.mine()),
                **({"accounts": {row["code"]: row["name"] for row in self.all("accounts")}} if self.can("entries.view") or self.can("accounts.view") else {}),  # Said when the mouse is over an account number
                "rates": self.rates_now(),
                "prefs": {row["key"]: json.loads(row["value"]) for row in self.rows("SELECT key,value FROM prefs WHERE user = ? ORDER BY key", self.user["id"])}, **({"owner": True} if self.owner() else {})}

    def rates_now(self):
        """The rate each currency has today."""
        found = []
        for one in self.all("currencies"):
            if one["active"]:
                started = [line for line in one["rates"] if line["from"] <= today()]
                found.append({"code": one["code"], "name": one["name"], "rate": started[-1]["rate"] if started else "", "from": started[-1]["from"] if started else ""})
        return found

    def setup(self, r):
        if self.company:
            raise Refused("The company already exists", 409)
        company, given = company_of(obj(r.get("company"), "Company")), obj(r.get("administrator"), "Administrator")
        self.db.execute("INSERT INTO company VALUES (1, ?)", (dump(company),))
        self.company = company
        for table in ("sites", "categories"):
            for given_record in self.lines(r[table]) if r.get(table) else []:
                self.save_record(table, {**given_record, "active": True}, True)
        if r.get("sites") and not self.record("sites", company["site"]):
            raise Refused("The first branch must be one of the branches")
        if company["headOffice"] and not self.record("sites", company["headOffice"]) and company["headOffice"] != company["site"]:
            raise Refused("The head office must be one of the branches")
        self.chart()
        user = self.write({"username": given.get("username"), "name": given.get("name"), "role": ADMIN, "permissions": [], "active": True, "password": given.get("password")})
        self.user = self.find(user)
        return 200, self.boot(), self.open(user)

    def sign_in(self, r, caller):
        username = r["username"].strip().lower()[:100] if isinstance(r.get("username"), str) else ""
        password = r["password"][:1000] if isinstance(r.get("password"), str) else ""
        place = watch.place_of(caller["ip"])
        here = f"IN {place} {username}"
        used = self.row("SELECT 1 AS n FROM visits WHERE username = ? AND ip = ? LIMIT 1", username, caller["ip"])
        # Before the password is looked at: that takes the computer a moment, which is what someone who floods it is after
        if self.held(here, TRIES):
            return 429, {"error": "Too many wrong passwords. Try again in 5 minutes."}, None
        if self.held(f"AT {place}", FROM_ONE) or not used and (self.held(f"TO {username}", FOR_ONE) or self.held("ALL", ALTOGETHER)):
            return 429, {"error": "Too many wrong passwords. Try again later."}, None
        found = self.row("SELECT * FROM users WHERE username = ?", username)
        right = matches(password, found["password"] if found else NOBODY)
        if not found or not right or not found["active"]:
            self.miss(here, LOCK_SECONDS, True)
            self.miss(f"AT {place}", 2 * LOCK_SECONDS)
            self.miss(f"TO {username}", 3600)
            self.miss("ALL", 2 * LOCK_SECONDS)
            return 401, {"error": "The user name or password is wrong"}, None
        blocked = self.over_vpn(caller, username)
        if blocked:
            return blocked
        self.db.execute("DELETE FROM failures WHERE username = ?", (here,))
        self.user = person(found)
        return 200, self.boot(), self.open(found["id"], REMEMBER_SECONDS if r.get("remember") is True else SESSION_SECONDS)

    def over_vpn(self, caller, username, what="Blocked a sign-in over a VPN"):
        """A sign-in or any other request over a VPN or datacenter is turned away, so nobody hides where they come from. The owner's own marked devices and this computer get through, and TOTE_VPN_OFF lifts it."""
        if os.environ.get("TOTE_VPN_OFF") == "1" or caller["ip"] in ("127.0.0.1", "Unknown") or watch.marked(self, caller) or not watch.datacenter(caller["ip"]):
            return None
        watch.sign(self, caller, what, username)
        return 403, {"error": "Tote cannot be opened over a VPN or anonymiser. Turn it off and try again.", "vpn": True}, None

    def find(self, user):
        found = self.row("SELECT * FROM users WHERE id = ?", user) if whole(user) else None
        if not found:
            raise Refused("This user does not exist", 404)
        return person(found)

    def write(self, given, user=None):
        """Adds a user, or changes the one with this id. An empty password keeps the present one."""
        username, name, role = words(given.get("username"), "User name", 32, True).lower(), words(given.get("name"), "Full name", 80, True), given.get("role")
        if not re.fullmatch(USERNAME, username):
            raise Refused("User name needs 3 to 32 letters, digits, dots, - or _")
        if role not in ROLES:
            raise Refused("Choose a role from the list")
        permissions, active = dump(permissions_of(role, given.get("permissions"))), int(given.get("active") is True)
        sites, known = given.get("sites", [self.company["site"]]), [site["code"] for site in self.all("sites")]
        if role != ADMIN and (not isinstance(sites, list) or not sites or any(site not in known for site in sites)):
            raise Refused("Choose at least one branch")
        sites = dump([] if role == ADMIN else [site for site in known if site in sites])
        same = self.row("SELECT id FROM users WHERE username = ?", username)
        if same and same["id"] != user:
            raise Refused(f"User name {username} is already taken")
        if user is None:
            return self.db.execute("INSERT INTO users (username,name,role,permissions,sites,active,password) VALUES (?,?,?,?,?,?,?)",
                                   (username, name, role, permissions, sites, active, new_password(given.get("password")))).lastrowid
        self.db.execute("UPDATE users SET username=?, name=?, role=?, permissions=?, sites=?, active=? WHERE id=?", (username, name, role, permissions, sites, active, user))
        if given.get("password"):
            self.db.execute("UPDATE users SET password=? WHERE id=?", (new_password(given["password"]), user))
        return user

    def save_user(self, given, token):
        if given.get("id") is None:
            return {"user": self.find(self.write(given))}
        before = self.find(given["id"])
        if self.owner(before["id"]) and not self.owner():
            raise Refused("This is the account of the developer of Tote. Only the developer can change it", 403)
        user = self.write(given, before["id"])
        after = self.find(user)
        if user == self.user["id"] and (not after["active"] or after["role"] != ADMIN):
            raise Refused("You cannot remove your own administrator access")
        if self.owner(user) and after["username"] != before["username"]:
            for table in ("visits", "acts"):  # Under the old login, others would see it
                self.db.execute(f"UPDATE {table} SET username = ? WHERE username = ?", (after["username"], before["username"]))
        if user == self.user["id"]:
            self.user = after  # The log writes this change under the login of now
        if not after["active"] or given.get("password") or after["role"] == ADMIN:
            self.stop_link(user)
        if not after["active"] or given.get("password"):
            self.db.execute("DELETE FROM sessions WHERE user = ? AND token <> ?", (user, digest(token)))
            self.db.execute("DELETE FROM devices WHERE user = ?", (user,))
        return {"user": after}

    # A link that signs one person in for some days, without a password. Only its digest is kept, so it shows once
    def links(self):
        return {"now": self.now, "address": outside(), "links": [dict(row) for row in self.rows("SELECT links.user,made,expires,used FROM links JOIN users ON users.id = links.user WHERE expires > ? ORDER BY links.user", self.now)]}

    def make_link(self, r):
        user, days = self.find(r.get("user")), count(r.get("days"), "Days", 1, 30)
        if user["role"] == ADMIN:
            raise Refused("An administrator signs in with a password, not with a link")
        if not user["active"]:
            raise Refused(f"{user['name']} is not active")
        self.stop_link(user["id"])
        token, expires = secrets.token_hex(32), self.now + days * 86400
        self.db.execute("INSERT INTO links VALUES (?, ?, ?, ?, 0)", (user["id"], digest(token), self.now, expires))
        return {"token": token, "expires": expires}

    def stop_link(self, user):
        """Ends the link of someone, and whoever is signed in with it: their session ends at the same second as the link."""
        self.db.execute("DELETE FROM sessions WHERE user = ? AND expires IN (SELECT expires FROM links WHERE user = ?)", (user, user))
        self.db.execute("DELETE FROM links WHERE user = ?", (user,))
        self.db.execute("DELETE FROM devices WHERE user = ? AND ends > 0", (user,))

    def by_link(self, r, caller):
        given = r["link"] if isinstance(r.get("link"), str) and re.fullmatch("[0-9a-f]{64}", r["link"]) else ""
        found = self.row("SELECT users.*, links.expires FROM links JOIN users ON users.id = links.user WHERE token = ? AND expires > ? AND active = 1", digest(given), self.now) if given else None
        if not found or found["role"] == ADMIN:
            return 401, {"error": "This link has ended or was replaced. Ask your administrator for a new one."}, None
        blocked = self.over_vpn(caller, found["username"])
        if blocked:
            return blocked
        self.db.execute("UPDATE links SET used = ? WHERE user = ?", (self.now, found["id"]))
        self.user = person(found)
        return 200, self.boot(), self.open(found["id"], found["expires"] - self.now)

    def clear(self, r, caller):
        """Starts fresh: without the documents and all that follows from them, or without anything at all. A checked copy is made first."""
        self.admin()
        everything = r.get("what") == "all"
        if not everything and r.get("what") != "documents":
            raise Refused("Choose what to clear")
        if everything and caller["ip"] != "127.0.0.1":
            raise Refused("Everything can be cleared only on the computer Tote runs on. A stranger could create the company again before you.")
        if not isinstance(r.get("name"), str) or r["name"].strip() != self.company["name"]:
            raise Refused("Type the name of the company exactly as it is")
        self.prove(r.get("password"), "The password is wrong")
        # This request holds the database, so nobody can add anything between the copy and the clearing
        folder = self.path.parent / "backups"
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        copy = folder / f"before-clearing-{time.strftime('%Y-%m-%dT%H-%M-%S', time.gmtime())}-{secrets.token_hex(2)}.sqlite"
        source = sqlite3.connect(f"{self.path.resolve().as_uri()}?mode=ro", uri=True, timeout=10)
        try:
            source.execute("VACUUM INTO ?", (str(copy),))
        finally:
            source.close()
        copy.chmod(0o600)
        made = sqlite3.connect(f"{copy.resolve().as_uri()}?mode=ro", uri=True)
        try:
            if made.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise Refused("The copy could not be made, so nothing was cleared")
        finally:
            made.close()
        for table in (*CLEARED, *((*TABLES, "company", "users", "sessions", "failures", "links", "prefs", "visits", "acts", "signs", "mine", "devices", "pushkey") if everything else ())):
            self.db.execute(f"DELETE FROM {table}")
        if everything:
            return 200, {"copy": str(copy)}, ""
        self.db.execute("DELETE FROM prefs WHERE key NOT IN (" + ",".join(f"'{key}'" for key in (*PREFS, "notify")) + ")")  # What the bell had shown is gone
        return 200, {"copy": str(copy)}, None

    def change_password(self, r, token):
        user = self.user["id"]
        self.prove(r.get("current"), "The current password is wrong")
        self.db.execute("UPDATE users SET password=? WHERE id=?", (new_password(r.get("password")), user))
        self.db.execute("DELETE FROM sessions WHERE user = ? AND token <> ?", (user, digest(token)))
        self.db.execute("DELETE FROM links WHERE user = ?", (user,))
        self.db.execute("DELETE FROM devices WHERE user = ?", (user,))
        return {}

    def prefer(self, r):
        """How someone set up a screen, kept with their login."""
        key, value = r.get("key"), dump(r.get("value"))
        if not isinstance(key, str) or len(value) > PREFS.get(key, 0):
            raise Refused("This cannot be kept")
        self.keep_pref(key, value)
        return {}

    def keep_pref(self, key, value):
        self.db.execute("INSERT INTO prefs VALUES (?, ?, ?) ON CONFLICT(user, key) DO UPDATE SET value = excluded.value", (self.user["id"], key, value))

    # Company and common data
    def save_company(self, given):
        company = company_of({**given, "mail": self.company.get("mail") if given.get("mail") is None else given["mail"]})
        if company["currency"] != self.company["currency"] and self.row("SELECT 1 FROM documents UNION SELECT 1 FROM entries LIMIT 1"):
            raise Refused("The currency cannot change once there are documents")
        if company["site"] != self.company["site"] and not self.record("sites", company["site"]):
            raise Refused(f"Branch {company['site']} does not exist")
        if company["headOffice"] and not self.record("sites", company["headOffice"]):
            raise Refused(f"Branch {company['headOffice']} does not exist")
        self.db.execute("UPDATE company SET payload = ?", (dump(company),))
        self.company = company
        self.chart()
        return {"company": company}

    def chart(self):
        """The accounts of the profile are always in the chart of accounts, and its branch among the branches."""
        self.db.execute("INSERT OR IGNORE INTO sites VALUES (?, ?)", (self.company["site"], dump({"code": self.company["site"], "name": self.company["siteName"], "active": True, "region": self.company["siteName"][:40], "address": "", "phone": ""})))
        for key, name in ACCOUNTS.items():
            if self.company[key]:
                self.db.execute("INSERT OR IGNORE INTO accounts VALUES (?, ?)", (self.company[key], dump({"code": self.company[key], "name": name, "active": True, "type": TYPES[key]})))

    def typed_account(self, account):
        """The accounts of the profile have their type from the start, and one under another has the type of that one."""
        main = self.record("accounts", account["under"]) if account.get("under") else None
        if main:
            return {**account, "type": self.typed_account(main)["type"]}
        return {**account, "type": account.get("type") or next((TYPES[key] for key in ACCOUNTS if self.company[key] == account["code"]), "")}

    def mains(self):
        """The main account of each account that is under one. A main account shows the total of its own entries and of those under it."""
        return {row["code"]: row["under"] for row in self.all("accounts") if row.get("under")}

    def family(self, account):
        """An account and those under it."""
        return [account, *(code for code, main in self.mains().items() if main == account)]

    def banks(self, method):
        """Where money that is not cash goes: the banks under the bank account, the machines under the POS account, or that account itself while it has none. A card goes to either."""
        bank, pos, every, found = self.company["bankAccount"], self.company["posAccount"], self.all("accounts"), []
        for main in [pos] if pos and method.startswith("POS") else [pos, bank] if pos and pos != bank and method == "Card" else [bank]:
            if main:
                found += [row for row in every if row.get("under") == main and row["active"]] or [row for row in every if row["code"] == main]
        return [{"code": row["code"], "name": row["name"]} for row in found]

    def banking(self):
        return {method: self.banks(method) for method in METHODS if method != "Cash"}

    def in_ten(self, main, key):
        """The accounts under a main one take the numbers of its own ten: 1001 to 1009 under 1000. A main account that does not end in a number has no such limit."""
        ten = ten_of(main)
        if ten is not None and key not in ten:
            raise Refused(f"Account {key} cannot be under {main}: its accounts are {ten[0]} to {ten[-1]}" if ten else f"Account {main} has no numbers left for accounts under it")

    def renumber(self, r):
        """Another number for an account, everywhere it is written. No amount changes. The accounts under a main one move with it."""
        self.admin()
        source, to = self.known("accounts", r.get("from")), code(r.get("to"), "New number")
        if not re.fullmatch(ACCOUNT, to):
            raise Refused("Account code can have letters and digits only")
        if self.record("accounts", to):
            raise Refused(f"Account {to} already exists")
        main = self.record("accounts", source).get("under")
        if main:
            self.in_ten(main, to)
        old, new, moves = ten_of(source), ten_of(to), []
        for held in self.family(source)[1:]:
            at = old.index(held) if old and held in old else -1
            into = held if at < 0 else new[at] if new and at < len(new) else ""
            if not into:
                raise Refused(f"Account {held} has no number under {to}")
            if into != held and self.record("accounts", into):
                raise Refused(f"Account {into} already exists")
            moves.append((held, into))
        for held, into in [(source, to), *moves]:
            if held != into:
                self.move_account(held, into)
        return {"code": to}

    def move_account(self, source, to):
        keep = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        self.db.execute("UPDATE accounts SET code = ?, payload = ? WHERE code = ?", (to, keep({**self.record("accounts", source), "code": to}), source))
        self.db.execute("UPDATE entries SET account = ? WHERE account = ?", (to, source))
        for row in self.all("accounts"):
            if row.get("under") == source:
                self.db.execute("UPDATE accounts SET payload = ? WHERE code = ?", (keep({**row, "under": to}), row["code"]))
        put = lambda held: keep({key: to if key in ("account", "bankAccount") and value == source else value for key, value in json.loads(held).items()})
        for row in self.rows("SELECT number,payload FROM documents WHERE json_extract(payload,'$.account') = ? OR json_extract(payload,'$.bankAccount') = ?", source, source):
            self.db.execute("UPDATE documents SET payload = ? WHERE number = ?", (put(row["payload"]), row["number"]))
        for row in self.rows("SELECT id,payload FROM queries WHERE json_extract(payload,'$.account') = ?", source):
            self.db.execute("UPDATE queries SET payload = ? WHERE id = ?", (put(row["payload"]), row["id"]))
        self.company = {key: to if key in ACCOUNTS and value == source else value for key, value in self.company.items()}
        self.db.execute("UPDATE company SET payload = ?", (keep(self.company),))

    def all(self, table):
        return [json.loads(row["payload"]) for row in self.rows(f"SELECT payload FROM {table} ORDER BY code")]

    def record(self, table, key):
        return self.stored(f"SELECT payload FROM {table} WHERE code = ?", str(key if key is not None else ""))

    def known(self, table, value):
        key = code(value, TABLES[table])
        if not self.record(table, key):
            raise Refused(f"{TABLES[table]} {key} does not exist")
        return key

    def dated(self, given, high):
        """Rates with the day each one starts."""
        rates = []
        for at, line in enumerate(self.lines(given), 1):
            rate = money(line.get("rate"), f"Line {at} rate")
            if high and (rate < 0 or rate > high):
                raise Refused(f"Line {at}: rate must be 0 to {high // UNIT}")
            if not high and rate <= 0:
                raise Refused(f"Line {at}: rate must be above 0")
            rates.append({"from": date_of(line.get("from"), f"Line {at} start date", True), "rate": text(rate)})
        rates.sort(key=lambda line: line["from"])
        if len({line["from"] for line in rates}) != len(rates):
            raise Refused("Two rates have the same start date")
        return rates

    def chain_for(self, key, given, before):
        """The chain a shop belongs to: another customer, such as its head office, that belongs to none itself. It gathers figures; each shop keeps its own credit."""
        was = (before or {}).get("chain") or ""
        chain = self.optional(given.get("chain", was), "Chain")
        if not chain or chain == was:
            return chain
        if chain == key:
            raise Refused("A customer cannot be a shop of itself")
        head = self.active("customers", chain)
        if head.get("chain"):
            raise Refused(f"Customer {chain} is a shop of {head['chain']}. Choose {head['chain']}")
        if any(one.get("chain") == key for one in self.all("customers")):
            raise Refused(f"Customer {key} has shops of its own, so it cannot be a shop itself")
        return chain

    def optional(self, value, name):
        return code(value, name) if words(value, name, 20) else ""

    def save_record(self, table, given, is_new):
        what = TABLES[table]
        if table == "rules":
            rule, level, tax = code(given.get("rule"), "Tax rule"), code(given.get("level"), "Tax level"), code(given.get("tax"), "Tax")
            if not self.record("taxes", tax):
                raise Refused(f"Tax {tax} does not exist")
            record = {"code": f"{rule}/{level}", "rule": rule, "level": level, "tax": tax, "active": given.get("active") is True}
        else:
            key = code(given.get("code"), f"{what} code")
            if table == "accounts" and not re.fullmatch(ACCOUNT, key):
                raise Refused("Account code can have letters and digits only")
            record = {"code": key, "name": words(given.get("name"), "Name", 80, True), "active": given.get("active") is True}
        key = record["code"]
        before = self.record(table, key)
        if is_new and before:
            raise Refused(f"{what} {key} already exists")
        if not is_new and not before:
            raise Refused(f"{what} {key} does not exist", 404)
        if table in ("customers", "suppliers"):
            record |= {"phone": phone(given.get("phone")), "email": mail(given.get("email")), "address": words(given.get("address"), "Address", 300),
                       "taxNumber": words(given.get("taxNumber"), "Tax number", 40), "taxRule": self.optional(given.get("taxRule"), "Tax rule")}
            before_terms = {"terms": "", **({"credit": "Free", "limit": text(0)} if table == "customers" else {}), **{key: before[key] for key in ("terms", "credit", "limit") if before and key in before}}
            terms = {"terms": self.optional(given.get("terms", before_terms["terms"]), "Payment term")}
            if terms["terms"] and terms["terms"] != before_terms["terms"]:
                self.active("terms", terms["terms"])
            if table == "customers":
                record |= {**whereabouts(given, before), "chain": self.chain_for(key, given, before)}
                terms |= {"credit": given.get("credit", before_terms["credit"]), "limit": text(money(given.get("limit", before_terms["limit"]) or "0", "Authorised credit"))}
                if terms["credit"] not in CREDITS or saved(terms["limit"]) < 0:
                    raise Refused("Choose the credit control, and an authorised credit of 0 or more")
            if terms != before_terms:
                self.need("credit.modify")
            record |= terms
        if table == "accounts":
            record["type"] = given.get("type") or (before or {}).get("type") or ""
            if record["type"] and record["type"] not in KEPT:
                raise Refused("Choose the type of the account")
            under = (before or {}).get("under") or "" if "under" not in given else words(given["under"], "Main account", 20).upper()
            if under:
                main = self.record("accounts", under)
                if not main or under == key:
                    raise Refused(f"Account {under} does not exist")
                if main.get("under"):
                    raise Refused(f"Account {under} is itself under {main['under']}")
                if len(self.family(key)) > 1:
                    raise Refused(f"Account {key} has accounts under it")
            record["under"] = under
            if under and (not before or (before.get("under") or "") != under):
                self.in_ten(under, key)
        if table == "terms":
            record |= {"days": count(given.get("days") or "0", "Days", 0, 3650), "months": count(given.get("months") or "0", "Months", 0, 120), "end": given.get("end") is True}
        if table == "prices":
            record |= self.price_list(given)
        if table == "products":
            price, purchase = money(given.get("price"), "Price"), money(given.get("purchasePrice") or "0", "Purchase price")
            if price < 0 or purchase < 0:
                raise Refused("Price must be 0 or more")
            stock, brand, box = given.get("stock") is True, self.known("brands", given["brand"]) if given.get("brand") else "", words(given.get("boxUnit"), "Box unit", 10).upper()
            expiry, sub, box_price = stock and given.get("expiry") is True, words(given.get("subBrand"), "Sub brand", 80), money(given["boxPrice"], "Box price") if given.get("boxPrice") else None
            if sub and (not brand or sub not in self.record("brands", brand)["subBrands"]):
                raise Refused(f"Sub brand {sub} does not belong to this brand")
            if box_price is not None and box_price < 0:
                raise Refused("Price must be 0 or more")
            minimums = {}
            for site, least in sorted(obj(given.get("minimums") or {}, "Minimum stock").items()):
                least = money(least or "0", "Minimum stock")
                if least < 0 or not self.record("sites", site):
                    raise Refused("Minimum stock must be 0 or more, for a branch that exists")
                if least:
                    minimums[site] = text(least)
            record |= {"category": self.known("categories", given.get("category")), "brand": brand, "subBrand": sub, "unit": words(given.get("unit"), "Unit", 10, True).upper(), "price": text(price), "purchasePrice": text(purchase),
                       "boxUnit": box, "boxSize": count(given.get("boxSize"), "Units per box", 2, 100000) if box else 1, "boxPrice": text(box_price) if box and box_price is not None else "",
                       "taxLevel": self.optional(given.get("taxLevel"), "Tax level"), "stock": stock, "expiry": expiry, "minimums": minimums if stock else {}, "negative": stock and not expiry and given.get("negative") is True}
            if box and box == record["unit"]:
                raise Refused("The box and the unit need different names")
            if before and any(before[name] != record[name] for name in ("stock", "unit", "expiry")) and self.row("SELECT 1 FROM movements WHERE product = ?", key):
                raise Refused("The unit, stock and expiry management cannot change once there are stock movements")
        if table == "taxes":
            record["rates"] = self.dated(given.get("rates"), HUNDRED)
        if table == "currencies":
            if key not in CURRENCIES or key == self.company["currency"]:
                raise Refused("Choose another currency from the list")
            record["rates"] = self.dated(given.get("rates"), 0)
        if table == "categories":
            if given.get("group") not in GROUPS:
                raise Refused(f"Choose {' or '.join(GROUPS)}")
            record["group"] = given["group"]
        if table == "brands":
            names = [words(name, "Sub brand", 80, True) for name in given.get("subBrands") or []] if isinstance(given.get("subBrands") or [], list) else []
            if len(names) > 200 or len(set(names)) != len(names):
                raise Refused("Every sub brand must be different")
            record["subBrands"] = names
        if table == "sites":
            if not re.fullmatch(SHORT, key):
                raise Refused("Branch code can have 1 to 5 letters or digits")
            if key == self.company["site"] and not record["active"]:
                raise Refused("The first branch stays active")
            record |= {"region": words(given.get("region"), "Region", 40) or record["name"][:40], "address": words(given.get("address"), "Address", 300), "phone": phone(given.get("phone"))}
        if table in COLORED:
            record["color"] = self.color_for(table, record, before, given)
        self.db.execute(f"INSERT INTO {table} VALUES (?, ?) ON CONFLICT(code) DO UPDATE SET payload = excluded.payload", (key, dump(record)))
        return {"record": record}

    def colors_of(self, table):
        """The colour of each region, category or brand. One that has none yet is given the next free one, and keeps it."""
        rows, of, found, taken = self.all(table), COLORED[table], {}, set()
        for row in rows:
            if row.get("color") and of(row) not in found and row["color"] not in taken:
                found[of(row)] = row["color"]
                taken.add(row["color"])
        for row in rows:
            color = found.get(of(row))
            if not color:
                color = found[of(row)] = next_color(taken)
                taken.add(color)
            if row.get("color") != color:
                self.db.execute(f"UPDATE {table} SET payload = ? WHERE code = ?", (dump({**row, "color": color}), row["code"]))
        return found

    def color_for(self, table, record, before, given):
        """The colour a record is saved with: the one chosen, else the one it has, else the next free one. No two of a kind have the same."""
        of = COLORED[table]
        key, held, wanted = of(record), self.colors_of(table), words(given.get("color"), "Colour", 7).lower()
        was, color = held.get(of(before)) if before else None, held.get(key)
        alike = [row for row in self.all("sites") if row["code"] != record["code"]] if table == "sites" else []
        if wanted and wanted not in (was, color):
            if not is_color(wanted):
                raise Refused("Choose a colour from the list")
            holder = next((name for name, one in held.items() if one == wanted), None)
            if holder is not None:
                raise Refused(f"{holder if table == 'sites' else self.record(table, holder)['name']} already has this colour")
            color = wanted
            for row in alike:
                if of(row) == key:
                    self.db.execute("UPDATE sites SET payload = ? WHERE code = ?", (dump({**row, "color": color}), row["code"]))
        if color:
            return color
        return was if was and not any(of(row) == of(before) for row in alike) else next_color(set(held.values()))  # A region that only gets another name keeps its colour

    def colors(self, mine):
        regions, seen = self.colors_of("sites"), {COLORED["sites"](site) for site in self.all("sites") if site["code"] in mine}
        return {"region": {name: color for name, color in regions.items() if name in seen}, "category": self.colors_of("categories"), "brand": self.colors_of("brands")}

    def price_list(self, given):
        """Prices for one customer or for all, from some quantity on, in the company's currency and without tax."""
        start, end, lines = date_of(given.get("from"), "Start date", True), date_of(given.get("to"), "End date"), []
        if end and end < start:
            raise Refused("The end date is before the start date")
        for index, line in enumerate(self.lines(given.get("lines"), COUNTED), 1):
            at, product = f"Line {index}", self.record("products", self.known("products", line.get("product")))
            least, price = money(line.get("minimum") or "0", f"{at} quantity"), money(line.get("price"), f"{at} price")
            if least < 0 or price < 0:
                raise Refused(f"{at}: quantity and price must be 0 or more")
            lines.append({"product": product["code"], "pack": self.packed(product, line, at)["pack"], "minimum": text(least), "price": text(price)})
        if len({(line["product"], line["pack"], line["minimum"]) for line in lines}) != len(lines):
            raise Refused("Two lines have the same product, unit and quantity")
        return {"customer": self.known("customers", given["customer"]) if given.get("customer") else "", "from": start, "to": end, "lines": lines}

    def listed(self, lists, party, product, pack, size, quantity):
        """The price in the company's currency: the customer's own list before the general one, then the highest quantity reached, then the newest list."""
        for customer in (party, ""):
            found = [(saved(line["minimum"]), one["from"], one["code"], line["price"]) for one in lists if one["customer"] == customer
                     for line in one["lines"] if line["product"] == product["code"] and line["pack"] == pack and saved(line["minimum"]) <= quantity]
            if found:
                return saved(max(found)[3])
        return saved(product["boxPrice"]) if pack == "box" and product["boxPrice"] else saved(product["price"]) * size

    def lists(self, date):
        return [one for one in self.all("prices") if one["active"] and one["from"] <= date and (not one["to"] or date <= one["to"])]

    def active(self, table, value):
        name = TABLES[table]
        key = code(value, name)
        found = self.record(table, key)
        if not found:
            raise Refused(f"{name} {key} does not exist")
        if not found["active"]:
            raise Refused(f"{name} {key} is not active")
        return found

    def tax_for(self, party, product, date):
        """Tote crosses the tax rule of the customer or supplier with the tax level of the product, and takes the latest rate that has started."""
        if not party["taxRule"] or not product["taxLevel"]:
            return {"tax": "", "rate": text(0)}
        rule = self.record("rules", f"{party['taxRule']}/{product['taxLevel']}")
        if not rule or not rule["active"]:
            raise Refused(f"No tax determination applies to rule {party['taxRule']} and level {product['taxLevel']}")
        started = [line for line in self.record("taxes", rule["tax"])["rates"] if line["from"] <= date]
        if not started:
            raise Refused(f"Tax {rule['tax']} has no rate on this date")
        return {"tax": rule["tax"], "rate": started[-1]["rate"]}

    # Documents
    def kind(self, kind):
        if not isinstance(kind, str) or kind not in KINDS:
            raise Refused("Unknown document type")
        return KINDS[kind]

    def load(self, number, kind):
        found = self.stored("SELECT payload FROM documents WHERE number = ? AND kind = ?", str(number if number is not None else ""), kind)
        if not found:
            raise Refused(f"This {KINDS[kind]['title'].lower()} does not exist", 404)
        if not {found["site"], found.get("to"), found.get("from")} & {*self.mine()}:  # A transfer is also seen where the goods arrive, and the order of a branch at the head office
            raise Refused("You have no access to this branch", 403)
        if kind == "register" and found["createdBy"] != self.user["username"] and not self.can("registers.modify"):
            raise Refused("This is the cash register of someone else", 403)
        return found

    def every(self, kind):
        return [json.loads(row["payload"]) for row in self.rows("SELECT payload FROM documents WHERE kind = ? ORDER BY id DESC", kind)]

    def near(self, kind, r):
        """Those of the branches asked for."""
        sites = self.scope(r)
        return [document for document in self.every(kind) if document["site"] in sites]

    def rate_for(self, currency, date):
        """The latest rate that has started. The document keeps it, so a later rate changes nothing that is there."""
        if currency == self.company["currency"]:
            return text(UNIT)
        started = [line for line in self.active("currencies", currency)["rates"] if line["from"] <= date]
        if not started:
            raise Refused(f"Currency {currency} has no rate on this date")
        return started[-1]["rate"]

    def ledger(self, given):
        """The currency of a ledger, and what turns an amount of an entry into it: at the rate in force on the day of that entry, never at another day's."""
        mine = self.company["currency"]
        code = words(given, "Ledger currency", 3).upper() or mine
        if code == mine:
            return code, lambda value, date, number: value
        kept, known = self.record("currencies", code), {}
        if not kept:
            raise Refused(f"{code} is not set up, so nothing can be shown in it. Add it under Conversion rates, or choose another ledger type")

        def turn(value, date, number):
            if not value:
                return 0
            if date not in known:
                started = [line for line in kept["rates"] if line["from"] <= date]
                if not started:
                    raise Refused(f"{code} has no rate on {'/'.join(reversed(date.split('-')))}, the date of entry {number}. Add a rate from that date under Conversion rates, or choose another ledger type")
                known[date] = saved(started[-1]["rate"])
            return divide(value * UNIT, known[date])
        return code, turn

    def named(self, document):
        side = SIDES.get(KINDS[document["kind"]]["side"])
        found = self.record(side["parties"], document["party"]) if side and document["party"] else None
        head = self.record("sites", document["from"]) if document.get("from") else None
        document = {**document, "partyName": found["name"] if found else f"{head['name']} (head office)" if head else ""}
        if document.get("bankAccount"):
            document["bankName"] = (self.record("accounts", document["bankAccount"]) or {}).get("name", "")
        if document.get("lines") and not self.can("margins.view"):  # What the goods cost is not for everyone
            document["lines"] = [{key: value for key, value in line.items() if key != "unitCost"} for line in document["lines"]]
        return document

    def around(self, d):
        """Who a document is for, how an invoice stands, and every document of the same order, from the quote to the payments, of the branches and kinds one may see."""
        kind = KINDS[d["kind"]]
        side = SIDES.get(kind["side"])
        find = lambda number, kind: self.stored("SELECT payload FROM documents WHERE number = ? AND kind = ?", number, kind) if number else None
        own = d if d.get("from") else find(d.get("order"), "porder") if d["kind"] == "transfer" else None
        if own:
            mine, sent = {*self.mine()}, [json.loads(row["payload"]) for row in self.rows("SELECT payload FROM documents WHERE kind = 'transfer' AND json_extract(payload,'$.order') = ? ORDER BY id", own["number"])]
            return {"related": [self.named(one) for one in [own, *sent] if {one["site"], one.get("from"), one.get("to")} & mine and self.can(f"{KINDS[one['kind']]['key']}.view")]}
        if not side:
            return {"related": []}
        party = self.record(side["parties"], d["party"]) if d["party"] else None
        order = find(d["number"] if kind["role"] == "order" else d["order"], side["order"])
        later = [side[role] for role in ("move", "back", "bill", "credit", "pay")]
        made = [json.loads(row["payload"]) for row in self.rows(f"SELECT payload FROM documents WHERE customer = ? AND kind IN ({marks(later)}) AND json_extract(payload,'$.order') = ? ORDER BY id", order["party"], *later, order["number"])] if order else []
        first, mine = find(order.get("first"), side["first"]) if order else None, self.mine()
        chain = [one for one in (first, order) if one] + [document for one in later for document in made if document["kind"] == one]
        found = {"related": [self.named(one) for one in chain if one["site"] in mine and (self.can(f"{KINDS[one['kind']]['key']}.view") or one["kind"] == "invoice" and self.own_bills() and one["createdBy"] == self.user["username"])]}
        if party:
            found["party"] = {key: party.get(key) or "" for key in ("name", "address", "phone", "email", "taxNumber", "rep")}
        if d.get("terms"):
            found["terms"] = (self.record("terms", d["terms"]) or {}).get("name") or d["terms"]
        if kind["role"] == "bill":
            found["standing"] = self.standing(d["number"], made, side)
        return found

    def standing(self, number, made, side):
        """What was credited and paid on an invoice, in its own currency. Payments of the order go to its invoices, the first due first."""
        bills = {one["number"]: {"number": one["number"], "due": one.get("due") or one["date"], "open": saved(one["total"]), "credited": 0, "paid": 0} for one in made if one["kind"] == side["bill"]}
        pool = 0
        for one in made:
            if one["kind"] == side["credit"] and one["bill"] in bills:
                bills[one["bill"]]["open"] -= saved(one["total"])
                bills[one["bill"]]["credited"] += saved(one["total"])
            elif one["kind"] == side["pay"]:
                pool += -saved(one["amount"]) if one.get("refund") else saved(one["amount"])
        for bill in bills.values():
            if bill["open"] < 0:
                pool, bill["open"] = pool - bill["open"], 0
        for bill in sorted(bills.values(), key=lambda bill: (bill["due"], bill["number"])):
            part = max(0, min(pool, bill["open"]))
            pool, bill["open"], bill["paid"] = pool - part, bill["open"] - part, part
        return {key: text(bills[number][key]) for key in ("credited", "paid", "open")}

    def list(self, r):
        self.seeing(r.get('kind'))
        start, end = date_of(r.get("from"), "Start date"), date_of(r.get("to"), "End date") or "9999-12-31"
        sites = self.scope(r)
        other, mine = {"transfer": "to", "porder": "from"}.get(r["kind"], ""), r["kind"] == "register" and not self.can("registers.modify") or r["kind"] == "invoice" and self.own_bills()
        paying = f" AND {AT_TILL}" if r["kind"] == "order" and self.till_only() else ""
        where = f"FROM documents WHERE kind = ? AND date BETWEEN ? AND ? AND (site IN ({marks(sites)}){f" OR json_extract(payload,'$.{other}') IN ({marks(sites)})" if other else ''}){" AND json_extract(payload,'$.createdBy') = ?" if mine else ''}{paying}"
        values = (r["kind"], start, end, *sites, *(sites if other else []), *([self.user["username"]] if mine else []))
        return {"total": self.row(f"SELECT count(*) AS n {where}", *values)["n"],
                "documents": [self.named(json.loads(row["payload"])) for row in self.rows(f"SELECT payload {where} ORDER BY id DESC LIMIT ?", *values, LISTED)]}

    def number(self, kind, site):
        counter = self.row("SELECT next FROM counters WHERE kind = ?", f"{kind}/{site}")
        after = counter["next"] if counter else 1
        while True:
            number = f"{self.company['prefixes'].get(kind) or KINDS[kind]['example']}{site}{after:08d}"
            after += 1
            if not self.row("SELECT 1 FROM documents WHERE number = ? UNION SELECT 1 FROM entries WHERE number = ?", number, number):
                break
        self.db.execute("INSERT INTO counters VALUES (?, ?) ON CONFLICT(kind) DO UPDATE SET next = excluded.next", (f"{kind}/{site}", after))
        return number

    def more(self, kind, r, origin=None):
        """What else is written on a document, such as the cell number or the carrier. What is not given follows from the document before it."""
        asked = FLOW["more"].get(kind)
        if not asked:
            return {}
        given, made, before = obj(r["more"], "Details") if "more" in r else {}, {}, (origin or {}).get("more") or {}
        if any(key not in {one[0] for one in asked} for key in given):
            raise Refused("Unknown detail")
        for key, label, *type in asked:
            value = given[key] if given.get(key) is not None else before.get(key) or ""
            if type == ["date"]:
                value = date_of(value, label)
            elif type == ["phone"]:
                value = phone(value, label)
            elif type == ["yes"]:
                if value not in ("", "Yes", "No"):
                    raise Refused(f"{label}: choose Yes or No")
            else:
                value = words(value, label, 200 if type == ["long"] else 60)
            made[key] = value
        return {"more": made}

    def make(self, kind, site, party, r, rest):
        origin = rest.get("first") or rest.get("order")
        document = {"kind": kind, "number": self.number(kind, site), "site": site, "party": party, "date": day(r.get("date")),
                    "reference": words(r.get("reference"), "Reference", 60), "createdBy": self.user["username"], **rest,
                    **self.more(kind, r, self.stored("SELECT payload FROM documents WHERE number = ?", origin) if origin else None)}
        if KINDS[kind]["role"] not in ("first", "order"):
            self.still_open(document["date"])
        self.db.execute("INSERT INTO documents (number,kind,customer,site,date,payload) VALUES (?,?,?,?,?,?)", (document["number"], kind, party, site, document["date"], dump(document)))
        self.log("Created", document)
        return self.named(document)

    def change(self, document):
        self.db.execute("UPDATE documents SET customer = ?, date = ?, payload = ? WHERE number = ?", (document["party"], document["date"], dump(document), document["number"]))

    def log(self, type, document, person="", details=()):
        """What happened, for the activity report and the alerts."""
        self.db.execute("INSERT INTO events (time,date,site,type,kind,number,party,amount,currency,user,person) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                        (self.now, today(), document["site"], type, document["kind"], document["number"], document["party"], document.get("total") or document.get("amount") or "", document.get("currency") or "", self.user["username"], person))
        if details:
            self.db.execute("INSERT INTO changes (event,details) SELECT max(id), ? FROM events WHERE number = ?", (json.dumps(details, ensure_ascii=False, separators=(",", ":")), document["number"]))

    def history(self, r):
        """Who did what with a document and when, from the first to the last. Each is a line of its own, and nothing that comes later takes its place."""
        self.seeing(r.get('kind'))
        document = self.load(r.get("number"), r["kind"])
        self.mine_only(document)
        if r["kind"] == "order":
            self.at_till(document)
        names = {row["username"]: row["name"] for row in self.rows("SELECT username,name FROM users")}
        rows = self.rows("SELECT events.id,time,date,type,user,details FROM events LEFT JOIN changes ON changes.event = events.id WHERE number = ? AND kind = ? ORDER BY events.id", document["number"], document["kind"])
        return {"number": document["number"], "events": [{**{key: row[key] for key in ("id", "time", "date", "type", "user")}, "name": names.get(row["user"]) or "", "changes": json.loads(row["details"]) if row["details"] else []} for row in rows]}

    def traced(self, before, after):
        """What a change did to a document: what it is called, what it was and what it is now."""
        found = []

        def put(label, was, now):
            was, now = ("Yes" if one is True else "" if one is False or one is None else str(one) for one in (was, now))
            if was != now:
                found.append([label, was, now])

        of = lambda line: line and f"{line['product']}, {line['quantity']}"
        for key, label in TRACED.items():
            put(label, before.get(key), after.get(key))
        for key, label, *_ in FLOW["more"].get(after["kind"], []):
            put(label, (before.get("more") or {}).get(key), (after.get("more") or {}).get(key))
        old, new = before.get("lines") or [], after.get("lines") or []
        for at in range(max(len(old), len(new))):
            a, b, name = old[at] if at < len(old) else None, new[at] if at < len(new) else None, f"Line {at + 1}"
            if not a or not b:
                put(name, of(a), of(b))
                continue
            for key, label in TRACED_LINE.items():
                put(f"{name}, {label}", a.get(key), b.get(key))
        return found

    def lines(self, given, most=200):
        if not isinstance(given, list) or not 0 < len(given) <= most:
            raise Refused(f"Enter between 1 and {most} lines")
        return [obj(line, f"Line {at}") for at, line in enumerate(given, 1)]

    def create(self, kind, r):
        role = KINDS[kind]["role"]
        if r.get("number") and role not in ("first", "order", "count"):
            raise Refused("This document cannot be changed")
        if role == "count":
            return self.count_save(r) if r.get("number") else self.count_start(r)
        if role == "stock":
            return self.adjust(kind, r)
        if role in ("till", "spend"):
            return self.till_start(r) if role == "till" else self.spend(r)
        make = {"first": self.first, "order": self.order, "move": self.move, "back": self.back, "bill": self.bill, "credit": self.credit, "pay": self.pay}[role]
        return make(kind, SIDES[KINDS[kind]["side"]], r)

    def packed(self, product, line, at):
        """The unit a line is counted in: the unit the stock is kept in, or a box of them."""
        pack = line.get("pack") or "unit"
        if pack not in ("unit", "box") or pack == "box" and not product["boxUnit"]:
            raise Refused(f"{at}: {product['code']} is not sold in boxes")
        return {"pack": pack, "unit": product["boxUnit"] if pack == "box" else product["unit"], "size": product["boxSize"] if pack == "box" else 1}

    def typed(self, side, party, given, date, rate, agreed=False):
        """Lines with products, quantities, prices and taxes, as typed. Selling below the price of the product takes the right to approve discounts."""
        found, free = [], side["party"] == "Supplier" or agreed or self.can("discounts.validate")
        lists = [] if free else self.lists(date)
        for index, line in enumerate(self.lines(given), 1):
            at, product, sample = f"Line {index}", self.active("products", line.get("product")), line.get("sample") is True and side["party"] == "Customer"
            quantity, gross = money(line.get("quantity"), f"{at} quantity"), 0 if sample else money(line.get("grossPrice"), f"{at} price")
            discount, packed = 0 if sample else money(line.get("discount") or "0", f"{at} discount"), self.packed(product, line, at)
            if quantity <= 0 or gross < 0 or discount < 0 or discount > HUNDRED:
                raise Refused(f"{at}: quantity must be above 0, price 0 or more, discount 0 to 100")
            if sample and packed["pack"] == "box":
                raise Refused(f"{at}: samples are given by the unit, not by the box")
            if not free and not sample:
                least = divide(self.listed(lists, party["code"], product, packed["pack"], packed["size"], quantity) * UNIT, saved(rate))
                if discount or gross < least:
                    raise Refused(f"{at}: the price of {product['code']} is {text(least)}. {'Ask for a discount on the invoice, so that it can be approved.' if self.company.get('posting') == BY_HAND else 'Ask for a discount on the order, so that it can be approved.'}")
            pieces(packed, quantity, at)
            found.append(priced({"product": product["code"], "description": product["name"], **packed, "sample": sample, "grossPrice": text(gross), "discount": text(discount),
                                 "netPrice": text(divide(gross * (HUNDRED - discount), HUNDRED)), **self.tax_for(party, product, date)}, quantity))
        return found

    def keep(self, kind, party, r, rest, start, site=""):
        """Keeps a new document, or the changes to one that is there."""
        if not r.get("number"):
            return self.make(kind, site or self.place(r), party, r, {**rest, **start})
        before = self.load(r["number"], kind)
        document = {**before, "party": party, "date": day(r.get("date")), "reference": words(r.get("reference"), "Reference", 60),
                    **rest, **self.more(kind, r, before), "changedBy": self.user["username"]}
        self.change(document)
        self.log("Changed", document, "", self.traced(before, document))
        return self.named(document)

    def priced_in(self, r, kind, date, source=None):
        """The currency of a quote or order, and its rate. A document keeps the rate it was made with, unless its own date or currency is changed."""
        currency = source["currency"] if source and source.get("currency") else r.get("currency") or self.company["currency"]
        before = self.load(r["number"], kind) if r.get("number") else None
        if before and before["currency"] == currency and before["date"] == date:
            return {"currency": currency, "rate": before["rate"]}
        return {"currency": currency, "rate": self.rate_for(currency, date)}

    # Quote, order, delivery, invoice, payment; and the same on the purchasing side.
    def first(self, kind, side, r):
        if r.get("number"):
            before = self.load(r["number"], kind)
            if before["order"]:
                raise Refused(f"{KINDS[kind]['title']} {before['number']} is already ordered by {before['order']}")
            if before.get("closed"):
                raise Refused(f"{KINDS[kind]['title']} {before['number']} is closed")
        if kind == "request":
            lines = []
            for index, line in enumerate(self.lines(r.get("lines")), 1):
                product, quantity = self.active("products", line.get("product")), money(line.get("quantity"), f"Line {index} quantity")
                if quantity <= 0:
                    raise Refused(f"Line {index}: quantity must be above 0")
                packed = self.packed(product, line, f"Line {index}")
                pieces(packed, quantity, f"Line {index}")
                lines.append({"product": product["code"], "description": product["name"], **packed, "quantity": text(quantity)})
            return self.keep(kind, "", r, {"lines": lines}, {"order": "", "closed": False})
        party, date, valid = self.active(side["parties"], r.get("party")), day(r.get("date")), date_of(r.get("valid"), "Validity date")
        if valid and valid < date:
            raise Refused("The validity date is before the quote date")
        money_in = self.priced_in(r, kind, date)
        lines = self.typed(side, party, r.get("lines"), date, money_in["rate"])
        return self.keep(kind, party["code"], r, {"valid": valid, **money_in, "lines": lines, **sums(lines)}, {"order": ""})

    def order(self, kind, side, r):
        """A Normal order is delivered and its deliveries are invoiced. A Direct invoicing order is invoiced and not delivered."""
        if kind == "porder":
            head, before = self.company.get("headOffice"), self.load(r["number"], kind) if r.get("number") else None
            if before.get("from") if before else head and (self.load(r["first"], side["first"])["site"] if r.get("first") else self.place(r)) != head:
                return self.branch_order(kind, side, r, before)
        name, category = KINDS[kind]["title"], r.get("category") if kind == "order" else NORMAL
        source = self.load(r["first"], side["first"]) if r.get("first") else None
        if category not in (NORMAL, DIRECT):
            raise Refused("Choose the order category")
        if source and source["order"]:
            raise Refused(f"{KINDS[side['first']]['title']} {source['number']} is already ordered by {source['order']}")
        if source and source.get("closed"):
            raise Refused(f"{KINDS[side['first']]['title']} {source['number']} is closed")
        if r.get("number"):
            before = self.load(r["number"], kind)
            if source:
                raise Refused("The order is there already")
            if before["closed"] or self.follows(side, before["number"]):
                raise Refused(f"{name} {before['number']} is closed or has other documents")
        party = self.active(side["parties"], source["party"] if source and source["party"] else r.get("party"))
        follows, date = source if source and kind == "order" else None, day(r.get("date"))
        money_in = self.priced_in(r, kind, date, follows)
        lines = self.typed(side, party, follows["lines"] if follows else r.get("lines"), date, money_in["rate"], bool(follows))
        if category == DIRECT:
            for line in lines:
                if self.record("products", line["product"])["stock"]:
                    raise Refused(f"Product {line['product']} is managed in stock, so it needs a delivery and not direct invoicing")
        if kind == "order" and party.get("credit") == "Blocked":
            raise Refused(f"Customer {party['code']} is blocked, so nothing can be sold to them")
        channel = {"channel": self.channel(r, party)} if kind == "order" else {}
        before = self.load(r["number"], kind) if r.get("number") else None
        usual = before.get("terms", "") if before and before["party"] == party["code"] else party.get("terms", "")
        terms = self.optional(r.get("terms", usual), "Payment term")
        if terms != usual:
            if terms:
                self.active("terms", terms)
            if kind == "order" and terms != party.get("terms", ""):
                self.need("credit.modify")
        order = self.keep(kind, party["code"], r, {**money_in, "category": category, **channel, "terms": terms, "lines": [{**line, "delivered": text(0)} for line in lines], **sums(lines)},
                          {"first": source["number"] if source else "", "reduced": text(0), "paid": text(0), "bill": "", "closed": False}, source["site"] if source else "")
        if any(line["sample"] for line in lines):
            self.log("Samples", order)
        if source:
            source["order"] = order["number"]
            self.change(source)
        return order

    def branch_order(self, kind, side, r, before):
        """A branch orders from the head office and not from a supplier: no prices, no invoice and no payment. The head office sends the goods with a stock transfer."""
        name, source, nil = KINDS[kind]["title"], self.load(r["first"], side["first"]) if r.get("first") else None, text(0)
        origin = before["from"] if before else self.active("sites", self.company["headOffice"])["code"]
        if source and source["order"]:
            raise Refused(f"{KINDS[side['first']]['title']} {source['number']} is already ordered by {source['order']}")
        if source and source.get("closed"):
            raise Refused(f"{KINDS[side['first']]['title']} {source['number']} is closed")
        if before:
            if source:
                raise Refused("The order is there already")
            self.by_branch(before)
            if before["closed"] or self.follows(side, before["number"]):
                raise Refused(f"{name} {before['number']} is closed or has other documents")
        lines = []
        for index, line in enumerate(self.lines(r.get("lines")), 1):
            at, product, quantity = f"Line {index}", self.active("products", line.get("product")), money(line.get("quantity"), f"Line {index} quantity")
            if not product["stock"]:
                raise Refused(f"Product {product['code']} is not managed in stock, so the head office cannot send it")
            if quantity <= 0:
                raise Refused(f"{at}: quantity must be above 0")
            packed = self.packed(product, line, at)
            pieces(packed, quantity, at)
            lines.append({"product": product["code"], "description": product["name"], **packed, "sample": False, "quantity": text(quantity), "grossPrice": nil, "discount": nil, "netPrice": nil, "amount": nil, "tax": "", "rate": nil, "taxAmount": nil, "delivered": nil})
        order = self.keep(kind, "", r, {"from": origin, "currency": self.company["currency"], "rate": text(UNIT), "category": BRANCH, "terms": "", "lines": lines, "net": nil, "tax": nil, "total": nil},
                          {"first": source["number"] if source else "", "reduced": nil, "paid": nil, "bill": "", "closed": False}, source["site"] if source else "")
        if not before:
            self.log("Branch order", {**order, "site": origin, "party": order["site"], "total": "", "currency": ""})
        if source:
            source["order"] = order["number"]
            self.change(source)
        return order

    def by_branch(self, order):
        if order["site"] not in self.mine():
            raise Refused("Only the branch that ordered can change its order", 403)

    def follows(self, side, order):
        return any(document.get("order") == order for kind in (side["move"], side["pay"], side["bill"], "transfer") for document in self.every(kind))

    def taken(self, source, given, done):
        """Takes the wanted quantities from the lines of the document they come from."""
        seen, found = set(), []
        for wanted in self.lines(given):
            at = wanted.get("line")
            if not whole(at) or not 1 <= at <= len(source["lines"]) or at in seen:
                raise Refused("Unknown line")
            seen.add(at)
            line = source["lines"][at - 1]
            quantity, left = money(wanted.get("quantity"), f"Line {at} quantity"), saved(line["quantity"]) - saved(line[done])
            if quantity <= 0:
                raise Refused(f"Line {at}: quantity must be above 0")
            if quantity > left:
                raise Refused(f"Line {at}: only {text(left)} left")
            pieces(line, quantity, f"Line {at}")
            add(line, done, quantity)
            found.append((at, line, quantity, wanted))
        return found

    def channel(self, r, party):
        """Who sells: the cashier, to a customer who pays before the goods leave, or the branch, to one with an authorised credit. A manager chooses; for everyone else it follows from the customer."""
        usual = CREDIT_SALE if saved(party.get("limit") or "0") > 0 else CASH_SALE
        asked = r.get("channel", usual)
        if asked not in (CASH_SALE, CREDIT_SALE):
            raise Refused("Choose the order type")
        if asked == CREDIT_SALE and usual != CREDIT_SALE:
            raise Refused(f"Customer {party['code']} has no authorised credit, so the order is paid at the cashier before the goods leave")
        if asked != usual and self.user["role"] not in ACCESS["managers"]["roles"] and not (r.get("number") and self.load(r["number"], "order").get("channel") == asked):
            raise Refused("Only a manager chooses the order type", 403)
        return asked

    def channel_of(self, order):
        """An order from before there were two types follows its customer."""
        return order.get("channel") or (CREDIT_SALE if saved((self.record("customers", order["party"]) or {}).get("limit") or "0") > 0 else CASH_SALE)

    def till_only(self):
        """Whoever takes payments and does nothing else with orders sees only those of customers who pay first."""
        return self.can("payments.create") and not self.can("orders.create") and not self.can("payments.post")

    def seen(self, order):
        return not self.till_only() or self.channel_of(order) == CASH_SALE

    def at_till(self, order):
        if not self.seen(order):
            raise Refused(f"Order {order['number']} is not paid at the cashier", 403)

    def paid_for(self, order):
        payments = [json.loads(row["payload"]) for row in self.rows("SELECT payload FROM documents WHERE kind = 'payment' AND customer = ?", order["party"])]
        return sum(-saved(one["amount"]) if one.get("refund") else saved(one["amount"]) for one in payments if one["order"] == order["number"] and one["posted"])

    def released(self, order):
        """The warehouse sees an order once its goods may leave: on credit at once, else when it is paid in full and the payments are posted."""
        limit = (self.record("customers", order["party"]) or {}).get("limit") or "0"
        return not waits(order) and (saved(limit) > 0 and self.channel_of(order) == CREDIT_SALE or saved(order["total"]) - saved(order["reduced"]) <= self.paid_for(order))

    def move(self, kind, side, r):
        """A delivery or a receipt. A receipt moves the stock at once, a delivery when it is validated."""
        order = self.load(r.get("order"), side["order"])
        if order["category"] == DIRECT:
            raise Refused(f"Order {order['number']} is for direct invoicing: it is invoiced, not delivered")
        if order.get("from"):
            raise Refused(f"Order {order['number']} is for the head office: its goods arrive with a stock transfer")
        if order["closed"]:
            raise Refused(f"{KINDS[side['order']]['title']} {order['number']} is closed")
        lines = []
        for at, line, quantity, given in self.taken(order, r.get("lines"), "delivered"):
            made = {"line": at, "product": line["product"], "description": line["description"], "pack": line["pack"], "unit": line["unit"], "size": line["size"], "sample": line["sample"],
                    "quantity": text(quantity), "returned": text(0), "deducted": text(0), "lots": [], "unitCost": text(0)}
            if kind == "receipt":
                product = self.record("products", line["product"])
                made |= {"lots": self.batch(product, given, quantity * line["size"], f"Line {at}"), "unitCost": text(divide(own(saved(line["netPrice"]), order["rate"]), line["size"]))}
            lines.append(made)
        self.change(order)
        if kind == "receipt":
            return self.moved(self.make(kind, order["site"], order["party"], r, {"order": order["number"], "validated": True, "bill": "", "lines": lines}), 1)
        self.allowed(order["party"], order)
        made = self.make(kind, order["site"], order["party"], r, {"order": order["number"], "validated": False, "printed": False, "bill": "", "lines": lines})
        return made if self.company.get("posting") == BY_HAND else self.validate(made["number"])

    # Customer credit
    def credit_of(self, customer):
        """What a customer owes for what was delivered or invoiced, with the journals entered by hand, and what is ordered and still to come; in the company's currency."""
        used = coming = 0
        for row in self.rows("SELECT payload FROM documents WHERE kind = 'order' AND customer = ?", customer):
            order = json.loads(row["payload"])
            if order["category"] == DIRECT:
                left = 0 if order["bill"] else saved(order["total"])
            else:
                left = 0 if order["closed"] else sum(worth(line, saved(line["quantity"]) - saved(line["delivered"])) for line in order["lines"])
            used, coming = used + own(self.balance(order) - left, order["rate"]), coming + own(left, order["rate"])
        other = self.company["supplierAccount"] if self.company["supplierAccount"] != self.company["customerAccount"] and self.record("suppliers", customer) else ""
        for row in self.rows("SELECT debit,credit FROM entries WHERE customer = ? AND source = '' AND account <> ?", customer, other):
            used += saved(row["debit"]) - saved(row["credit"])
        return used, coming

    def allowed(self, customer, goods=None):
        """Goods leave only for a customer with an authorised credit, and within it if it is controlled. Without one the order is paid in full first, by payments that are posted."""
        found = self.record("customers", customer)
        if found.get("credit") == "Blocked":
            raise Refused(f"Customer {customer} is blocked, so nothing can be delivered to them")
        if found.get("credit") == "Controlled" and self.credit_of(customer)[0] > saved(found["limit"]):
            raise Refused(f"Customer {customer} is over the authorised credit. A payment, or a higher credit, is needed first.")
        if goods:
            self.settled(goods)
        if goods and not self.released(goods):
            why = "it is an order for the cashier" if saved(found.get("limit") or "0") > 0 else f"customer {customer} has no authorised credit"
            raise Refused(f"Order {goods['number']} is not paid in full, and {why}. Its payments must be made and posted before the goods leave.")

    def over(self, customer):
        """Said when an order is made, as its goods will wait."""
        found = self.record("customers", customer)
        return f"With this order {found['name']} goes over the authorised credit, so not everything can be delivered before a payment." if found.get("credit") == "Controlled" and sum(self.credit_of(customer)) > saved(found["limit"]) else ""

    def moved(self, document, way):
        """Loaded again, because what a person is shown leaves out what they may not see."""
        self.shift(self.load(document["number"], document["kind"]), way)
        return document

    def validate(self, number):
        delivery = self.load(number, "delivery")
        if delivery["validated"]:
            raise Refused(f"Delivery {delivery['number']} is already validated")
        self.still_open(delivery["date"])
        self.allowed(delivery["party"], self.load(delivery["order"], "order"))
        delivery |= {"validated": True, "validatedBy": self.user["username"]}
        self.send(delivery, [""] * len(delivery["lines"]), True)
        self.log("Validated", delivery)
        return self.named(delivery)

    def own_bills(self):
        """Whoever may create invoices and not view them, as the warehouse, sees the ones they made and no sales figures."""
        return self.can("invoices.create") and not self.can("invoices.view")

    def seeing(self, name):
        kind = self.kind(name)
        if not (name == "invoice" and self.own_bills()):
            self.need(f"{kind['key']}.view")

    def mine_only(self, document):
        if document["kind"] == "invoice" and self.own_bills() and document["createdBy"] != self.user["username"]:
            raise Refused("This is the invoice of someone else", 403)

    def unprinted(self, delivery):
        """With deliveries and invoices posted at once the delivery note is printed first and invoiced after. One from before this rule has nothing about printing."""
        return delivery.get("printed") is False and self.company.get("posting") != BY_HAND

    def printed(self, number):
        delivery = self.load(number, "delivery")
        if not delivery["validated"]:
            raise Refused(f"Delivery {delivery['number']} is not validated yet")
        if delivery.get("printed") is not True:
            delivery["printed"] = True
            self.change(delivery)
        self.log("Printed", delivery)
        return self.named(delivery)

    def back(self, kind, side, r):
        """Before the delivery is invoiced a return lowers what will be invoiced; after it, a credit memo is needed."""
        move, name = self.load(r.get("move"), side["move"]), KINDS[side["move"]]["title"]
        if not move["validated"]:
            raise Refused(f"{name} {move['number']} is not validated yet")
        order, deducted, updated = self.load(move["order"], side["order"]), not move["bill"], r.get("updateOrder") is True
        if updated and (not deducted or order["closed"]):
            raise Refused(f"The order can only be updated while it is open and the {name.lower()} is not invoiced")
        value, lines = 0, []
        for at, line, quantity, given in self.taken(move, r.get("lines"), "returned"):
            ordered = order["lines"][line["line"] - 1]
            if deducted:
                add(line, "deducted", quantity)
            if updated:
                add(ordered, "delivered", -quantity)
            value += worth(ordered, quantity)
            lines.append({"line": at, "product": line["product"], "description": line["description"], "pack": line["pack"], "unit": line["unit"], "size": line["size"], "quantity": text(quantity), "lots": self.again(line, quantity * line["size"]),
                          "unitCost": line["unitCost"], "reason": words(given.get("reason"), f"Line {at} return reason", 200, True)})
        if deducted and not updated:
            add(order, "reduced", value)
        self.change(order)
        self.change(move)
        made = self.make(kind, move["site"], move["party"], r, {"move": move["number"], "order": order["number"], "deducted": deducted, "updated": updated, "credit": "", "lines": lines})
        return self.moved(made, 1 if kind == "return" else -1)

    def close(self, kind, number):
        """Closes what is left on an order: it will not be delivered, nor paid."""
        order, name, left = self.load(number, kind), KINDS[kind]["title"], False
        if order["closed"]:
            raise Refused(f"{name} {order['number']} is already closed")
        if kind == "request":
            if order["order"]:
                raise Refused(f"{name} {order['number']} is already ordered by {order['order']}")
            order |= {"closed": True, "closedBy": self.user["username"]}
            self.change(order)
            self.log("Closed", order)
            return self.named(order)
        if order["category"] == DIRECT:
            raise Refused("An order for direct invoicing is not closed")
        for line in order["lines"]:
            quantity = saved(line["quantity"]) - saved(line["delivered"])
            if quantity > 0:
                left = True
                add(order, "reduced", worth(line, quantity))
        if not left:
            raise Refused(f"Nothing is left on {order['number']}")
        order |= {"closed": True, "closedBy": self.user["username"]}
        self.change(order)
        self.log("Closed", order)
        return self.named(order)

    def balance(self, order):
        return saved(order["total"]) - saved(order["reduced"]) - saved(order["paid"])

    # Cash registers: each cashier has one open at a branch. What was counted when it closed is what the next one starts with
    def till_of(self, site):
        return self.stored("SELECT payload FROM documents WHERE kind = 'register' AND site = ? AND json_extract(payload,'$.createdBy') = ? AND json_extract(payload,'$.state') = 'Open'", site, self.user["username"])

    def tills(self):
        return {site: {"number": found["number"], "cash": found["closing"]} for site in self.mine() if (found := self.till_of(site))}

    def till_last(self, site):
        return self.stored("SELECT payload FROM documents WHERE kind = 'register' AND site = ? AND json_extract(payload,'$.createdBy') = ? AND json_extract(payload,'$.state') = 'Closed' ORDER BY id DESC LIMIT 1", site, self.user["username"])

    def till_start(self, r):
        """The first register of a cashier starts with money that came from somewhere: from the bank, with its own entry, or it is in the cash account already."""
        site = self.place(r)
        is_open, last = self.till_of(site), self.till_last(site)
        opening = saved(last["counted"]) if last else money(r.get("opening") or "0", "Opening balance")
        if is_open:
            raise Refused(f"Your cash register {is_open['number']} is still open at {site}")
        if opening < 0:
            raise Refused("The opening balance must be 0 or more")
        first = not last and opening > 0
        opened_from, description = str(r.get("openedFrom") or "") if first else "", words(r.get("description"), "Description", 200, first)
        if first and opened_from not in OPENED:
            raise Refused("Choose where the opening balance came from")
        bank = self.method({**r, "method": OPENED[0]}, site).get("bankAccount", "") if opened_from == OPENED[0] else ""
        made = self.make("register", site, "", {**r, "date": today()}, {"description": description, "openedFrom": opened_from, **({"bankAccount": bank} if bank else {}), "entry": "", "state": "Open", "opening": text(opening), "revenue": text(0), "expense": text(0), "closing": text(opening),
                                                                        "counted": "", "difference": "", "note": "", "closedBy": "", "closedOn": ""})
        if opened_from != OPENED[0]:
            return made

        def account(key):
            if not self.company[key]:
                raise Refused(f"Enter the {ACCOUNTS[key].lower()} in the company profile first")
            return self.company[key]

        till = self.load(made["number"], "register")
        till["entry"] = self.number("entry", site)
        self.post(till["entry"], till["date"], f"Opening balance, {description}", till["number"], site, [(account("cashAccount"), "", opening), (bank or account("bankAccount"), "", -opening)])
        self.change(till)
        return self.named(till)

    def till_done(self, r):
        till, counted = self.load(r.get("number"), "register"), money(r.get("counted"), "Counted amount")
        self.need("registers.create" if till["createdBy"] == self.user["username"] else "registers.modify")
        if till["state"] != "Open":
            raise Refused(f"Cash register {till['number']} is already closed")
        if counted < 0:
            raise Refused("The counted amount must be 0 or more")
        difference = counted - saved(till["closing"])
        till |= {"state": "Closed", "counted": text(counted), "difference": text(difference), "note": words(r.get("note"), "Reason for the difference", 200, difference != 0), "closedBy": self.user["username"], "closedOn": today()}
        self.change(till)
        self.log("Closed", till)
        return self.named(till)

    def method(self, r, site):
        """How it is paid and, for cash, the open register it goes through."""
        method = r.get("method", "Bank transfer")
        if method not in METHODS:
            raise Refused("Choose how it is paid")
        if method != "Cash":
            banks, given = [one["code"] for one in self.banks(method)], words(r.get("bankAccount"), "Bank", 20).upper()
            if given and given not in banks:
                raise Refused(f"{given} is not a bank or POS machine for this way of paying")
            if not given and len(banks) > 1:
                raise Refused("Choose the bank or the POS machine")
            picked = given or (banks[0] if banks else "")
            return {"method": method, "register": "", **({"bankAccount": picked} if picked and picked != self.company["bankAccount"] else {})}
        till = self.till_of(site)
        if not till:
            raise Refused(f"Open your cash register at {site} first")
        if day(r.get("date")) < till["date"]:
            raise Refused(f"The date is before cash register {till['number']} was opened")
        return {"method": method, "register": till["number"]}

    def cash(self, number, amount, back=False):
        """Puts cash in the register, or takes it out when below 0."""
        till = self.stored("SELECT payload FROM documents WHERE number = ?", number)
        if till["state"] != "Open":
            raise Refused(f"Cash register {number} is closed")
        if back:
            add(till, "revenue" if amount < 0 else "expense", -abs(amount))
        else:
            add(till, "expense" if amount < 0 else "revenue", abs(amount))
        add(till, "closing", amount)
        if saved(till["closing"]) < 0:
            raise Refused(f"There is not enough cash in register {number}")
        self.change(till)

    def through(self, till):
        """Everything that went through a register, with what was in it after each."""
        balance, found = saved(till["opening"]), []
        for row in self.rows("SELECT payload FROM documents WHERE kind IN ('payment','ppayment','expense') AND site = ? AND json_extract(payload,'$.register') = ? ORDER BY id", till["site"], till["number"]):
            d = self.named(json.loads(row["payload"]))
            worth = flow_of(d)
            balance += worth
            found.append({**{key: d[key] for key in ("number", "kind", "date", "party", "partyName", "amount", "currency", "rate", "posted")}, "description": d.get("description") or d.get("order"), "worth": text(worth), "balance": text(balance)})
        return found

    def spend(self, r):
        """Money paid without a supplier: a cost, or cash that is taken to the bank."""
        site, account, amount = self.place(r), self.typed_account(self.active("accounts", r.get("account"))), money(r.get("amount"), "Amount")
        currency = r.get("currency") or self.company["currency"]
        rate, way = self.rate_for(currency, day(r.get("date"))), self.method(r, site)
        if amount <= 0:
            raise Refused("Amount must be above 0")
        if account["type"] != "Expense" and not (way["method"] == "Cash" and account["code"] in [one["code"] for one in self.banks(OPENED[0])]):
            raise Refused("Choose an account of the type Expense")
        made = self.make("expense", site, "", r, {"account": account["code"], "accountName": account["name"], "description": words(r.get("description"), "Description", 200, True), "currency": currency, "rate": rate, "amount": text(amount), **way, "posted": False, "entry": ""})
        if way["register"]:
            self.cash(way["register"], flow_of(made))
        return made

    def repay(self, kind, refund, action):
        """Paying a customer back is for those who may do the same with credit memos: the branch admin."""
        if kind == "payment" and refund:
            self.need(f"credits.{action}")

    def pay(self, kind, side, r):
        refund = r.get("refund") is True
        self.repay(kind, refund, "create")
        order, amount = self.load(r.get("order"), side["order"]), money(r.get("amount"), "Amount")
        if kind == "payment":
            self.at_till(order)
            self.settled(order)
        most = -self.balance(order) if refund else self.balance(order)
        if amount <= 0:
            raise Refused("Amount must be above 0")
        if amount > most:
            raise Refused(f"Only {text(max(0, most))} was paid too much" if refund else f"Amount is above the order balance of {text(max(0, most))}")
        way = self.method(r, order["site"])
        add(order, "paid", -amount if refund else amount)
        self.change(order)
        made = self.make(kind, order["site"], order["party"], r, {"currency": order["currency"], "rate": order["rate"], "order": order["number"], "refund": refund, "amount": text(amount), **way, "posted": False, "entry": ""})
        if way["register"]:
            self.cash(way["register"], flow_of(made))
        return made

    def billed(self, move, order):
        """The lines of a delivery that are still to be invoiced, at the prices of its order."""
        found = []
        for at, line in enumerate(move["lines"], 1):
            quantity = saved(line["quantity"]) - saved(line["deducted"])
            if quantity > 0:
                found.append({**priced(order["lines"][line["line"] - 1], quantity), "move": at, "credited": text(0), "unitCost": line["unitCost"]})
        return found

    def bill(self, kind, side, r):
        move = self.load(r["move"], side["move"]) if r.get("move") else None
        order = self.load(move["order"] if move else r.get("order"), side["order"])
        source = move or order
        name = KINDS[source["kind"]]["title"]
        if source["bill"]:
            raise Refused(f"{name} {source['number']} is already invoiced by {source['bill']}")
        if move and not move["validated"]:
            raise Refused(f"{name} {move['number']} is not validated yet")
        if move and self.unprinted(move):
            raise Refused(f"{name} {move['number']} is not printed yet. Print it first, then it can be invoiced.")
        if not move:
            self.settled(order)
        if not move and order["category"] != DIRECT:
            raise Refused(f"{name} {order['number']} is invoiced from its {KINDS[side['move']]['title'].lower()}")
        lines = self.billed(move, order) if move else [{**priced(line, saved(line["quantity"])), "move": 0, "credited": text(0), "unitCost": text(self.cost(self.record("products", line["product"]), order["site"]))} for line in order["lines"]]
        if not lines:
            raise Refused(f"Everything on {source['number']} was returned")
        invoice = self.make(kind, order["site"], order["party"], r, {"currency": order["currency"], "rate": order["rate"], "order": order["number"], "move": move["number"] if move else "", "terms": order.get("terms", ""), "due": due_of(day(r.get("date")), self.record("terms", order.get("terms"))), "lines": lines, **sums(lines), "posted": False, "entry": ""})
        self.sold(self.load(invoice["number"], kind))
        source["bill"] = invoice["number"]
        self.change(source)
        if kind == "invoice" and not move:
            self.allowed(order["party"])
        return self.post_document(kind, invoice["number"]) if kind == "invoice" and self.company.get("posting") != BY_HAND else invoice

    def credit(self, kind, side, r):
        """A credit memo on a return, or on an invoice."""
        back, name = self.load(r["back"], side["back"]) if r.get("back") else None, KINDS[side["back"]]["title"]
        if back and back["credit"]:
            raise Refused(f"{name} {back['number']} already has credit memo {back['credit']}")
        if back and back["deducted"]:
            raise Refused(f"{name} {back['number']} was taken off the invoice, so there is nothing to credit")
        invoice = self.load(self.load(back["move"], side["move"])["bill"] if back else r.get("bill"), side["bill"])
        self.settled(invoice)
        order = self.load(invoice["order"], side["order"])
        place = {line["move"]: at for at, line in enumerate(invoice["lines"], 1)}
        wanted = [{"line": place.get(line["line"], 0), "quantity": line["quantity"]} for line in back["lines"]] if back else r.get("lines")
        lines = [{**priced({key: value for key, value in line.items() if key not in ("credited", "move")}, quantity), "line": at, "unitCost": line["unitCost"] if back else text(0)} for at, line, quantity, _ in self.taken(invoice, wanted, "credited")]
        self.change(invoice)
        credit = self.make(kind, invoice["site"], invoice["party"], r, {"currency": order["currency"], "rate": order["rate"], "order": order["number"], "back": back["number"] if back else "", "bill": invoice["number"],
                                                       "lines": lines, **sums(lines), "posted": False, "entry": ""})
        self.sold(self.load(credit["number"], kind))
        if back:
            back["credit"] = credit["number"]
            self.change(back)
        add(order, "reduced", saved(credit["total"]))
        self.change(order)
        return credit

    # A discount on an invoice that is there: one person asks, another approves
    def settled(self, invoice):
        """Until its discount is decided an order is not paid, delivered or invoiced, and an invoice is not posted."""
        if waits(invoice):
            raise Refused(f"{'Order' if invoice['kind'] == 'order' else 'Invoice'} {invoice['number']} has a discount that waits for approval")

    def asking(self, r):
        kind = r["kind"] if "kind" in r else "invoice"
        if kind not in ("order", "invoice"):
            raise Refused("A discount goes on an order or an invoice")
        found = self.load(r.get("number"), kind)
        if kind == "order":
            self.at_till(found)
        return found

    def ask(self, r):
        invoice, percent = self.asking(r), money(r.get("percent"), "Discount")
        what = "Order" if invoice["kind"] == "order" else "Invoice"
        self.settled(invoice)
        if what == "Order":
            if invoice["closed"] or invoice["bill"] or self.follows(SIDES["sale"], invoice["number"]):
                raise Refused(f"Order {invoice['number']} is closed or has other documents")
        elif invoice["posted"] or any(saved(line["credited"]) for line in invoice["lines"]):
            raise Refused(f"Invoice {invoice['number']} is posted or credited: use a credit memo")
        if (invoice.get("askedDiscount") or {}).get("state") == "Approved":
            raise Refused(f"{what} {invoice['number']} already has a discount")
        if percent <= 0 or percent > HUNDRED:
            raise Refused("The discount must be above 0 and at most 100")
        invoice["askedDiscount"] = {"percent": text(percent), "reason": words(r.get("reason"), "Reason", 200, True), "by": self.user["username"], "date": today(), "state": "Waiting", "decidedBy": "", "note": "", "value": text(0)}
        self.change(invoice)
        self.log("Discount asked", invoice)
        return self.named(invoice)

    def decide(self, r):
        invoice = self.asking(r)
        was = self.load(r.get("number"), invoice["kind"])
        asked = invoice.get("askedDiscount")
        if not asked or asked["state"] != "Waiting":
            raise Refused(f"{'Order' if invoice['kind'] == 'order' else 'Invoice'} {invoice['number']} has no discount that waits for approval")
        if asked["by"] == self.user["username"] and self.user["role"] != ADMIN:
            raise Refused("Someone else must approve the discount you asked for", 403)
        approved = r.get("approve") is True
        asked |= {"state": "Approved" if approved else "Refused", "decidedBy": self.user["username"], "note": words(r.get("note"), "Note", 200)}
        if approved and invoice["kind"] == "order":
            before, left, lines = saved(invoice["total"]), HUNDRED - saved(asked["percent"]), []
            for line in invoice["lines"]:
                if not line["sample"]:
                    off = HUNDRED - divide((HUNDRED - saved(line["discount"])) * left, HUNDRED)
                    line = {**priced({**line, "discount": text(off), "netPrice": text(divide(saved(line["grossPrice"]) * (HUNDRED - off), HUNDRED))}, saved(line["quantity"])), "delivered": line["delivered"]}
                lines.append(line)
            invoice |= {"lines": lines, **sums(lines)}
            asked["value"] = text(before - saved(invoice["total"]))
        elif approved:
            before, lines = saved(invoice["total"]), []
            for line in invoice["lines"]:
                line["netPrice"] = text(divide(saved(line["netPrice"]) * (HUNDRED - saved(asked["percent"])), HUNDRED))
                lines.append(priced(line, saved(line["quantity"])))
            invoice |= {"lines": lines, **sums(lines)}
            asked["value"] = text(before - saved(invoice["total"]))
            order = self.load(invoice["order"], "order")
            add(order, "reduced", saved(asked["value"]))
            self.change(order)
            self.sold(invoice)
        self.change(invoice)
        self.log("Discount approved" if approved else "Discount refused", invoice, asked["by"], self.traced(was, invoice))
        return self.named(invoice)

    def sold(self, document):
        """The lines of an invoice or credit memo in the company's currency, for the figures. A credit memo without a return is money only."""
        self.db.execute("DELETE FROM sales WHERE number = ?", (document["number"],))
        if document["kind"] not in ("invoice", "credit"):
            return
        way = 1 if document["kind"] == "invoice" else -1 if document["back"] else 0
        for at, line in enumerate(document["lines"], 1):
            quantity = saved(line["quantity"]) * line["size"] * way
            self.db.execute("INSERT INTO sales VALUES (?,?,?,?,?,?,?,?,?,?)", (document["number"], at, document["kind"], document["date"], document["site"], line["product"], document["party"], quantity,
                            own(saved(line["amount"]), document["rate"]) * (1 if document["kind"] == "invoice" else -1), divide(quantity * saved(line["unitCost"]), UNIT)))

    def post_document(self, kind, number):
        """Makes the accounting entry. After this the document stays as it is."""
        document, role, side = self.load(number, kind), KINDS[kind]["role"], SIDES.get(KINDS[kind]["side"])
        self.repay(kind, document.get("refund"), "post")
        if document["posted"]:
            raise Refused(f"{document['number']} is already posted")
        self.settled(document)

        def account(key):
            if not self.company[key]:
                raise Refused(f"Enter the {ACCOUNTS[key].lower()} in the company profile first")
            return self.company[key]

        source, at = "cashAccount" if document.get("method") == "Cash" else "bankAccount", "" if document["currency"] == self.company["currency"] else f" ({document['currency']} at {document['rate']})"
        if role == "spend":
            paid = own(saved(document["amount"]), document["rate"])
            document |= {"posted": True, "postedBy": self.user["username"], "entry": self.number("entry", document["site"])}
            self.post(document["entry"], document["date"], document["description"] + at, document["number"], document["site"], [(document["account"], "", paid), (document.get("bankAccount") or account(source), "", -paid)])
            self.change(document)
            self.log("Posted", document)
            return self.named(document)
        minus = (side["party"] == "Supplier") != (role == "credit" or document.get("refund") is True)
        if role == "pay":
            amount = own(saved(document["amount"]), document["rate"])
            lines = [(document.get("bankAccount") or account(source), "", amount), (account(side["control"]), document["party"], -amount)]
        else:
            net, tax = (own(saved(document[key]), document["rate"]) for key in ("net", "tax"))
            lines = [(account(side["control"]), document["party"], net + tax), (account(side["trade"]), "", -net)]
            if tax:
                lines.append((account(side["tax"]), "", -tax))
        document |= {"posted": True, "postedBy": self.user["username"], "entry": self.number("entry", document["site"]) if role == "pay" else document["number"]}
        self.post(document["entry"], document["date"], f"{'Refund' if document.get('refund') else KINDS[kind]['title']} for {document['order']}{at}", document["number"], document["site"],
                  [(code, party, -amount if minus else amount) for code, party, amount in lines])
        self.change(document)
        self.log("Posted", document)
        if kind == "invoice":
            self.tell(document)
        return self.named(document)

    def post(self, number, date, description, source, site, lines):
        """Above 0 is a debit, below it a credit. A line can have its own description."""
        self.still_open(date)
        if sum(line[2] for line in lines):
            raise Refused("Debit and credit are not equal")
        for at, (account, party, amount, *own) in enumerate((line for line in lines if line[2]), 1):
            self.db.execute("INSERT INTO entries (number,line,date,account,customer,debit,credit,currency,description,source,site) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                            (number, at, date, account, party, text(amount) if amount > 0 else "", text(-amount) if amount < 0 else "", self.company["currency"], (own and own[0]) or description, source, site))

    def remove(self, kind, number):
        """Takes back a document nothing else rests on. Its number is not used again."""
        d, role, side = self.load(number, kind), KINDS[kind]["role"], SIDES.get(KINDS[kind]["side"])
        name, title = f"{KINDS[kind]['title']} {d['number']}", lambda role: KINDS[side[role]]["title"]
        self.repay(kind, d.get("refund"), "delete")
        if d.get("posted"):
            raise Refused(f"{name} is posted and cannot be deleted")
        if role not in ("first", "order"):
            self.still_open(d["date"])
        if d.get("register"):
            self.cash(d["register"], -flow_of(d), True)
        if role == "spend":
            pass  # Nothing rests on it
        elif role == "first":
            if d["order"]:
                raise Refused(f"{name} is ordered by {d['order']}")
        elif role == "order":
            if d.get("from"):
                self.by_branch(d)
            if self.follows(side, d["number"]):
                raise Refused(f"{name} has other documents")
            if d["first"]:
                first = self.load(d["first"], side["first"])
                first["order"] = ""
                self.change(first)
        else:
            order = self.load(d["order"], side["order"])
            if role == "move":
                if kind == "delivery" and d["validated"]:
                    raise Refused(f"{name} is validated and cannot be deleted")
                if d["bill"]:
                    raise Refused(f"{name} is invoiced by {d['bill']}")
                if order["closed"]:
                    raise Refused(f"{title('order')} {order['number']} is closed")
                if any(back["move"] == d["number"] for back in self.every(side["back"])):
                    raise Refused(f"{name} has a return")
                for line in d["lines"]:
                    add(order["lines"][line["line"] - 1], "delivered", -saved(line["quantity"]))
                if kind == "receipt":
                    self.shift(d, -1)
            if role == "pay":
                add(order, "paid", saved(d["amount"]) if d["refund"] else -saved(d["amount"]))
            if role == "back":
                move = self.load(d["move"], side["move"])
                if d["credit"]:
                    raise Refused(f"{name} has credit memo {d['credit']}")
                if d["deducted"] and move["bill"]:
                    raise Refused(f"{title('move')} {move['number']} is invoiced by {move['bill']}")
                if d["updated"] and order["closed"]:
                    raise Refused(f"{title('order')} {order['number']} is closed")
                for line in d["lines"]:
                    source = move["lines"][line["line"] - 1]
                    for lot in line["lots"]:
                        add(next(held for held in source["lots"] if held["lot"] == lot["lot"]), "returned", -saved(lot["quantity"]))
                    ordered, quantity = order["lines"][source["line"] - 1], saved(line["quantity"])
                    add(source, "returned", -quantity)
                    if d["deducted"]:
                        add(source, "deducted", -quantity)
                    if d["updated"]:
                        add(ordered, "delivered", quantity)
                        if saved(ordered["delivered"]) > saved(ordered["quantity"]):
                            raise Refused(f"The goods of {name} were delivered again")
                    elif d["deducted"]:
                        add(order, "reduced", -worth(ordered, quantity))
                self.change(move)
                self.shift(d, -1 if kind == "return" else 1)
            if role == "bill":
                if d.get("askedDiscount"):
                    add(order, "reduced", -saved(d["askedDiscount"]["value"]))
                if any(credit["bill"] == d["number"] for credit in self.every(side["credit"])):
                    raise Refused(f"{name} has a credit memo")
                if d["move"]:
                    if any(back["move"] == d["move"] and not back["deducted"] for back in self.every(side["back"])):
                        raise Refused(f"Goods on {name} were returned")
                    move = self.load(d["move"], side["move"])
                    move["bill"] = ""
                    self.change(move)
                else:
                    order["bill"] = ""
            if role == "credit":
                invoice = self.load(d["bill"], side["bill"])
                for line in d["lines"]:
                    add(invoice["lines"][line["line"] - 1], "credited", -saved(line["quantity"]))
                self.change(invoice)
                if d["back"]:
                    back = self.load(d["back"], side["back"])
                    back["credit"] = ""
                    self.change(back)
                add(order, "reduced", -saved(d["total"]))
            self.change(order)
        self.db.execute("DELETE FROM documents WHERE number = ?", (d["number"],))
        self.db.execute("DELETE FROM sales WHERE number = ?", (d["number"],))
        self.log("Deleted", d)
        return {"deleted": d["number"]}

    # Stock
    def on_hand(self, product, site):
        return self.row("SELECT coalesce(sum(quantity), 0) AS n FROM stock WHERE product = ? AND site = ?", product, site)["n"]

    def cost(self, product, site):
        """What one unit cost on average at this branch, or the purchase price of the product until something was received."""
        found = self.row("SELECT cost FROM costs WHERE product = ? AND site = ?", product["code"], site)
        return found["cost"] if found else saved(product["purchasePrice"])

    def batch(self, product, given, quantity, at):
        """The batch goods arrive in. Goods with an expiry date must have both."""
        if not product["stock"]:
            return []
        if not product["expiry"]:
            return [{"lot": "", "expiry": "", "quantity": text(quantity), "returned": text(0)}]
        lot, expiry = words(given.get("lot"), f"{at} batch", 30, True).upper(), date_of(given.get("expiry"), f"{at} expiry date", True)
        same = self.row("SELECT expiry FROM stock WHERE product = ? AND lot = ? AND expiry <> ?", product["code"], lot, expiry)
        if same:
            raise Refused(f"{at}: batch {lot} already has the expiry date {same['expiry']}")
        return [{"lot": lot, "expiry": expiry, "quantity": text(quantity), "returned": text(0)}]

    def pick(self, product, site, quantity, lot, sale):
        """The batches goods leave from: what expires first goes first, and customers get nothing that has expired."""
        if not product["stock"]:
            return []
        if not product["expiry"]:
            return [{"lot": "", "expiry": "", "quantity": text(quantity), "returned": text(0)}]
        held = self.rows("SELECT lot,expiry,quantity FROM stock WHERE product = ? AND site = ? AND quantity > 0 AND (? = '' OR lot = ?) ORDER BY expiry,lot", product["code"], site, lot, lot)
        good, left, found = [row for row in held if not sale or row["expiry"] >= today()], quantity, []
        for row in good:
            part = min(left, row["quantity"])
            if part > 0:
                found.append({"lot": row["lot"], "expiry": row["expiry"], "quantity": text(part), "returned": text(0)})
                left -= part
        if left > 0:
            raise Refused(f"Product {product['code']}: only {text(quantity - left)} {product['unit']} in stock at {site}{' that has not expired' if len(good) < len(held) else ''}")
        return found

    def again(self, line, quantity):
        """The batches goods come back to: those they went out of or came in with."""
        found, left = [], quantity
        for lot in line["lots"]:
            part = min(left, saved(lot["quantity"]) - saved(lot["returned"]))
            if part > 0:
                add(lot, "returned", part)
                found.append({"lot": lot["lot"], "expiry": lot["expiry"], "quantity": text(part), "returned": text(0)})
                left -= part
        return found

    def shift(self, document, way):
        """Moves the goods of a document in (1) or out (-1), batch by batch, for the products that are managed in stock."""
        for index in range(len(document["lines"])):
            self.shift_line(document, index, way)

    def send(self, document, lots, sale):
        """Picks the batches of each line and takes them out before the next line picks, as lines can share a product."""
        for index, line in enumerate(document["lines"]):
            product = self.record("products", line["product"])
            line |= {"lots": self.pick(product, document["site"], saved(line["quantity"]) * line["size"], lots[index], sale), "unitCost": text(self.cost(product, document["site"]))}
            self.shift_line(document, index, -1)
        self.change(document)

    def shift_line(self, document, at, way, place=""):
        site, line, index = place or document["site"], document["lines"][at], at + 1
        product = self.record("products", line["product"])
        counting = self.row("SELECT number FROM counting WHERE product = ? AND site = ?", product["code"], site) if line["lots"] else None
        if counting:
            raise Refused(f"Product {product['code']} is being counted at {site} ({counting['number']}). Validate or release the count first.")
        for lot in line["lots"]:
            quantity, before = saved(lot["quantity"]) * way, self.on_hand(product["code"], site)
            held = self.row("SELECT quantity FROM stock WHERE product = ? AND site = ? AND lot = ?", product["code"], site, lot["lot"])
            after = (held["quantity"] if held else 0) + quantity
            if way < 0 and after < 0 and not product["negative"]:
                raise Refused(f"Product {product['code']}: only {text(held['quantity'] if held else 0)} {product['unit']} in stock at {site}. This movement would make the stock negative.")
            if document["kind"] in ("receipt", "preturn") or document["kind"] == "transfer" and way > 0:  # The average moves with what is bought or arrives from another branch, and with what goes back to the supplier
                base = max(before, 0) if way > 0 else before
                value = divide(base * self.cost(product, site) + quantity * saved(line["unitCost"]), base + quantity) if base + quantity > 0 else 0
                if value > 0:
                    self.db.execute("INSERT INTO costs VALUES (?, ?, ?) ON CONFLICT(product, site) DO UPDATE SET cost = excluded.cost", (product["code"], site, value))
            self.db.execute("INSERT INTO stock VALUES (?, ?, ?, ?, ?) ON CONFLICT(product, site, lot) DO UPDATE SET quantity = excluded.quantity, expiry = excluded.expiry", (product["code"], site, lot["lot"], lot["expiry"], after))
            self.db.execute("INSERT INTO movements (date,product,quantity,before,after,type,document,line,party,user,site,lot,expiry) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                            (document["date"], product["code"], text(quantity), text(before), text(before + quantity), KINDS[document["kind"]]["title"], document["number"], index, document["party"], self.user["username"], site, lot["lot"], lot["expiry"]))

    def adjust(self, kind, r):
        """A miscellaneous receipt or issue, or a transfer that leaves one branch and arrives at another at once, with its batches and its cost."""
        arriving = kind == "transfer"
        description, lines, wanted, source = words(r.get("description"), "Description", 200, not arriving), [], [], self.load(r["order"], "porder") if arriving and r.get("order") else None
        if source and not source.get("from"):
            raise Refused(f"Order {source['number']} is for a supplier, not for the head office")
        if source and source["closed"]:
            raise Refused(f"{KINDS['porder']['title']} {source['number']} is closed")
        site = self.place({"site": source["from"]} if source else r)
        to = self.active("sites", source["site"] if source else r.get("to"))["code"] if arriving else ""
        given = [{**{key: line[key] for key in ("product", "pack", "unit", "size")}, "quantity": text(quantity), "lot": wish.get("lot")} for _, line, quantity, wish in self.taken(source, r.get("lines"), "delivered")] if source else self.lines(r.get("lines"))
        if to == site:
            raise Refused("Choose another branch for the goods to go to")
        for index, line in enumerate(given, 1):
            at, product, quantity = f"Line {index}", self.active("products", line.get("product")), money(line.get("quantity"), f"Line {index} quantity")
            if not product["stock"]:
                raise Refused(f"Product {product['code']} is not managed in stock")
            if quantity <= 0:
                raise Refused(f"{at}: quantity must be above 0")
            packed = {key: line[key] for key in ("pack", "unit", "size")} if source else self.packed(product, line, at)
            size = pieces(packed, quantity, at)
            wanted.append(words(line.get("lot"), f"{at} batch", 30).upper())
            lines.append({"product": product["code"], "description": product["name"], **packed, "quantity": text(quantity), "lots": self.batch(product, line, size, at) if kind == "stockin" else []})
        made = self.make(kind, site, "", r, {**({"to": to} if arriving else {}), **({"order": source["number"]} if source else {}), "description": description, "lines": lines})
        if kind == "stockin":
            return self.moved(made, 1)
        self.send(made := self.load(made["number"], kind), wanted, False)
        for index in range(len(lines) if arriving else 0):
            self.shift_line(made, index, 1, to)
        if source:
            self.change(source)
        return self.named(made)

    # Stock counts: what should be there is listed, the goods stand still, and the differences go into the stock
    def count_start(self, r):
        site, lines, categories = self.place(r), [], {row["code"]: row["group"] for row in self.all("categories")}
        wanted = {key: words(r.get(key), key.capitalize(), 20) for key in ("group", "category", "brand", "product")}
        held = {}
        for row in self.rows("SELECT product,lot,expiry,quantity FROM stock WHERE site = ? AND quantity <> 0 ORDER BY product,expiry,lot", site):
            held.setdefault(row["product"], []).append(row)
        for p in self.all("products"):
            values = {"group": categories[p["category"]], "category": p["category"], "brand": p["brand"], "product": p["code"]}
            if not p["stock"] or any(value and value != values[key] for key, value in wanted.items()):
                continue
            there = held.get(p["code"], [])
            if not there and r.get("empty") is True and p["active"] and not p["expiry"]:
                there = [{"lot": "", "expiry": "", "quantity": 0}]
            for row in there:
                lines.append({"product": p["code"], "description": p["name"], "unit": p["unit"], "lot": row["lot"], "expiry": row["expiry"], "stock": text(row["quantity"]), "counted": "", "variance": "", "lots": [], "unitCost": text(self.cost(p, site))})
        if not lines:
            raise Refused("There is nothing to count here")
        if len(lines) > COUNTED:
            raise Refused(f"A count can have at most {COUNTED} lines. Choose a category or a brand.")
        made = self.make("count", site, "", r, {"description": words(r.get("description"), "Description", 200), "state": "Open", "lines": lines})
        for product in dict.fromkeys(line["product"] for line in lines):
            other = self.row("SELECT number FROM counting WHERE product = ? AND site = ?", product, site)
            if other:
                raise Refused(f"Product {product} is already being counted at {site} ({other['number']})")
            self.db.execute("INSERT INTO counting VALUES (?, ?, ?)", (product, site, made["number"]))
        return made

    def count_open(self, number):
        found = self.load(number, "count")
        if found["state"] != "Open":
            raise Refused(f"Stock count {found['number']} is already {found['state'].lower()}")
        return found

    def count_save(self, r):
        """Keeps what was counted so far. An empty quantity is not counted yet, and 0 means there is nothing."""
        found = self.count_open(r["number"])
        for given in self.lines(r.get("lines"), COUNTED):
            at = given.get("line")
            if not whole(at) or not 1 <= at <= len(found["lines"]):
                raise Refused("Unknown line")
            line, typed = found["lines"][at - 1], words(given.get("counted"), f"Line {at} quantity", 30)
            amount = money(typed, f"Line {at} quantity") if typed else 0
            if amount < 0:
                raise Refused(f"Line {at}: quantity must be 0 or more")
            line |= {"counted": text(amount) if typed else "", "variance": text(amount - saved(line["stock"])) if typed else ""}
        found["changedBy"] = self.user["username"]
        self.change(found)
        self.log("Changed", found)
        return self.named(found)

    def count_done(self, number):
        found = self.count_open(number)
        self.still_open(found["date"])
        missing = sum(not line["counted"] for line in found["lines"])
        if missing:
            raise Refused(f"{missing} of {len(found['lines'])} lines are not counted yet. Enter 0 where there is nothing.")
        self.db.execute("DELETE FROM counting WHERE number = ?", (found["number"],))
        found |= {"state": "Validated", "validatedBy": self.user["username"]}
        for index, line in enumerate(found["lines"]):
            variance = saved(line["variance"])
            if variance:
                line["lots"] = [{"lot": line["lot"], "expiry": line["expiry"], "quantity": text(abs(variance)), "returned": text(0)}]
                self.shift_line(found, index, 1 if variance > 0 else -1)
        self.change(found)
        self.log("Validated", found)
        return self.named(found)

    def release(self, number):
        """Gives the goods free again without changing the stock."""
        found = self.count_open(number)
        self.db.execute("DELETE FROM counting WHERE number = ?", (found["number"],))
        found |= {"state": "Released", "changedBy": self.user["username"]}
        self.change(found)
        self.log("Released", found)
        return self.named(found)

    def movements(self, r):
        self.need("stock.view")
        product, start, end = words(r.get("product"), "Product", 20).upper(), date_of(r.get("from"), "Start date"), date_of(r.get("to"), "End date") or "9999-12-31"
        lot = words(r.get("lot"), "Batch", 30).upper()
        sites = self.scope(r)
        cost = self.can("margins.view")
        where, values = f"FROM movements WHERE (? = '' OR product = ?) AND (? = '' OR lot = ?){" AND lot = ''" if r.get('blank') is True else ''} AND date BETWEEN ? AND ? AND site IN ({marks(sites)})", (product, product, lot, lot, start, end, *sites)
        return {"total": self.row(f"SELECT count(*) AS n {where}", *values)["n"],
                "movements": [{**dict(row), "origin": row["origin"] or "", "cost": cost and row["cost"] or ""} for row in self.rows(f"SELECT date,product,quantity,before,after,type,document,line,party,user,site,lot,expiry,(SELECT kind FROM documents WHERE documents.number = movements.document) AS kind,(SELECT json_extract(payload,'$.order') FROM documents WHERE documents.number = movements.document) AS origin,(SELECT json_extract(payload,'$.lines['||(movements.line-1)||'].unitCost') FROM documents WHERE documents.number = movements.document) AS cost {where} ORDER BY id {'' if r.get('oldest') is True else 'DESC '}LIMIT ?", *values, LISTED)]}

    # Accounting periods: closed one after the other, and nothing is dated in a closed one
    def closed(self):
        return self.row("SELECT coalesce(max(until), '') AS d FROM periods")["d"]

    def still_open(self, date):
        until = self.closed()
        if date <= until:
            raise Refused(f"The period to {until} is closed. Use a later date.")

    def months(self):
        """The months of the fiscal year, from the first thing that was dated to today."""
        first = self.row("SELECT min(d) AS d FROM (SELECT min(date) AS d FROM documents UNION ALL SELECT min(date) FROM entries UNION ALL SELECT min(date) FROM movements UNION ALL SELECT min(start) FROM periods)")["d"] or today()
        begins, at = int(self.company["fiscalYearStart"][:2]), date.fromisoformat(first).replace(day=1)
        begin, found = lambda month: month.replace(day=min(begins, monthrange(month.year, month.month)[1])), []
        if begin(at).isoformat() > first:
            at = moved_on(at, -1)
        while begin(at).isoformat() <= today():
            found.append((begin(at).isoformat(), (begin(moved_on(at, 1)) - timedelta(days=1)).isoformat()))
            at = moved_on(at, 1)
        return found

    def waiting(self, start, end):
        return self.row("""SELECT count(*) AS n FROM documents WHERE date BETWEEN ? AND ? AND (kind IN ('invoice','credit','payment','pinvoice','pcredit','ppayment','expense') AND json_extract(payload,'$.posted') = 0
            OR kind = 'delivery' AND json_extract(payload,'$.validated') = 0 OR kind IN ('count','register') AND json_extract(payload,'$.state') = 'Open')""", start, end)["n"]

    def periods(self, r):
        done = {row["until"]: row for row in self.rows("SELECT until,user,date FROM periods")}
        return {"periods": [{"from": start, "to": end, "closed": end <= self.closed(), "by": done[end]["user"] if end in done else "", "on": done[end]["date"] if end in done else "", "ended": end < today(), "waiting": 0 if end <= self.closed() else self.waiting(start, end)}
                            for start, end in reversed(self.months())]}

    def period(self, type, end):
        self.log(type, {"site": self.company["site"], "kind": "period", "number": end, "party": ""})
        return self.periods({})

    def close_period(self, r):
        end, until = date_of(r.get("to"), "End date", True), self.closed()
        following = next(((start, last) for start, last in self.months() if last > until), None)
        if not following or following[1] != end:
            raise Refused(f"Periods are closed in order. The next one ends on {following[1]}." if following else "There is no period to close")
        if end >= today():
            raise Refused("This period has not ended yet")
        waiting = self.waiting(*following)
        if waiting:
            raise Refused(f"{waiting} {'document' if waiting == 1 else 'documents'} in this period must be posted, validated or deleted first")
        self.db.execute("INSERT INTO periods VALUES (?, ?, ?, ?)", (end, following[0], self.user["username"], today()))
        return self.period("Closed", end)

    def open_period(self, r):
        end = date_of(r.get("to"), "End date", True)
        if end != self.closed():
            raise Refused("Only the last closed period can be opened again")
        self.db.execute("DELETE FROM periods WHERE until = ?", (end,))
        return self.period("Opened", end)

    # Email: what to send is kept with the posting itself, and sent afterwards (lib/mail.ts, port/mail.py)
    def queue(self, site, number, recipient, subject, body):
        self.db.execute("INSERT INTO mails (time,site,number,recipient,subject,body,state,tries,changed,error) VALUES (?,?,?,?,?,?,'Waiting',0,?,'')", (self.now, site, number, recipient, subject, body, self.now))

    def tell(self, invoice):
        """One email for the people of the company, and one for the customer when that is chosen and there is an address."""
        wanted = self.company.get("mail")
        if not wanted or not wanted["on"]:
            return
        customer, site, name = self.record("customers", invoice["party"]), self.record("sites", invoice["site"]), self.company["legalName"]
        shown = lambda value: "/".join(reversed(value.split("-")))
        lines = [f"{line['product']}  {line['description']}: {figure(line['quantity'], 0)} {line['unit']} x {'free sample' if line['sample'] else figure(line['netPrice'])} = {figure(line['amount'])}" for line in invoice["lines"]]
        facts = [f"Invoice: {invoice['number']}", f"Date: {shown(invoice['date'])}", f"Due date: {shown(invoice.get('due') or invoice['date'])}", f"Order: {invoice['order']}"]
        total = [f"Total excluding tax: {figure(invoice['net'])}", f"Tax: {figure(invoice['tax'])}", f"Total including tax: {figure(invoice['total'])} {invoice['currency']}"]
        for one in filter(None, wanted["copy"].split(", ")):
            self.queue(invoice["site"], invoice["number"], one, f"Invoice {invoice['number']} posted: {customer['name']}, {figure(invoice['total'])} {invoice['currency']}",
                       "\n".join([f"{self.user['name']} posted an invoice at {site['name']}.", "", f"Customer: {customer['name']} ({customer['code']})", *facts, "", *lines, "", *total]))
        if wanted["customers"] and customer["email"]:
            self.queue(invoice["site"], invoice["number"], customer["email"], f"Invoice {invoice['number']} from {name}", "\n".join([f"Dear {customer['name']},", "", "Here are the details of your invoice.", "", *facts, "", *lines, "", *total, "", name]))

    def mail_test(self):
        wanted = self.company.get("mail") or {}
        to = (wanted.get("copy") or "").split(", ")[0] or wanted.get("from")
        if not wanted.get("on") or not to:
            raise Refused("Switch the emails on and save the company profile first")
        self.queue(self.company["site"], "", to, f"Test email from {self.company['name']}", "The emails of Tote work.")
        return {"to": to}

    def mails(self, r):
        self.need("mails.view")
        sites = self.scope(r)
        where = f"FROM mails WHERE site IN ({marks(sites)})"
        return {"on": bool((self.company.get("mail") or {}).get("on")), "total": self.row(f"SELECT count(*) AS n {where}", *sites)["n"],
                "mails": [dict(row) for row in self.rows(f"SELECT id,time,site,number,recipient,subject,state,tries,error {where} ORDER BY id DESC LIMIT ?", *sites, LISTED)]}

    def rate_codes(self):
        """The currencies to ask the rate of; the asking itself is in port/rates.py, after the database is let go."""
        codes = [one["code"] for one in self.all("currencies") if one["active"]]
        if not codes:
            raise Refused("No other currency is set up")
        return {"own": self.company["currency"], "codes": codes}

    def rate_today(self, r):
        """The rate of a currency from today on. Documents that are there keep theirs."""
        currency, now = self.active("currencies", r.get("currency")), today()
        return self.save_record("currencies", {**currency, "rates": [*(line for line in currency["rates"] if line["from"] != now), {"from": now, "rate": r.get("rate")}]}, False)

    # Accounting
    def journal(self, r):
        date, description, lines = day(r.get("date")), words(r.get("description"), "Description", 200, True), []
        for index, line in enumerate(self.lines(r.get("lines")), 1):
            at, account = f"Line {index}", self.active("accounts", line.get("account"))
            debit, credit = money(line.get("debit") or "0", f"{at} debit"), money(line.get("credit") or "0", f"{at} credit")
            if debit < 0 or credit < 0 or (debit == 0) == (credit == 0):
                raise Refused(f"{at}: enter a debit or a credit above 0")
            party = self.optional(line.get("party"), "Customer or supplier")
            if party and not self.record("customers", party) and not self.record("suppliers", party):
                raise Refused(f"{at}: {party} is not a customer or supplier")
            lines.append((account["code"], party, debit - credit, words(line.get("description"), f"{at} description", 200)))
        if len(lines) < 2:
            raise Refused("A journal needs at least 2 lines")
        site = self.place(r)
        number = self.number("entry", site)
        self.post(number, date, description, "", site, lines)
        return {"number": number}

    def matches(self):
        """The matching ID of each entry line. The invoices, credit memos, payments and other journals of one order carry one ID, and every other journal has
        its own. Without a customer or supplier nothing is left open, as a journal is always balanced. IDs are counted over the whole company, in the order things were posted, so none is given twice. It is in capitals, with the date of the last
        line, once each account of a customer or supplier in it comes to nothing, and in small letters while something is open."""
        groups, found = {}, {}

        def letters(at):
            name = ""
            while at > 0:
                name, at = chr(65 + (at - 1) % 26) + name, (at - 1) // 26
            return name

        for row in self.rows("SELECT entries.id,entries.number,entries.date,account,entries.customer AS party,debit,credit,json_extract(documents.payload,'$.order') AS root FROM entries LEFT JOIN documents ON documents.number = entries.source ORDER BY entries.id"):
            group = groups.setdefault(row["root"] or row["number"], {"at": len(groups) + 1, "left": {}, "date": "", "last": "", "lines": []})
            group["lines"].append(row["id"])
            group["last"] = max(group["last"], row["date"])
            if row["party"]:
                place = (row["account"], row["party"])
                group["left"][place] = group["left"].get(place, 0) + saved(row["debit"]) - saved(row["credit"])
                group["date"] = max(group["date"], row["date"])
        for group in groups.values():
            letter = letters(group["at"] + 702)  # The first is AAA: those of one and two letters are passed over
            same = {"match": letter.lower(), "matched": ""} if any(group["left"].values()) else {"match": letter, "matched": group["date"] or group["last"]}
            found.update(dict.fromkeys(group["lines"], same))
        return found

    def entries(self, r):
        self.need("entries.view")
        account, party = words(r.get("account"), "Account", 20).upper(), words(r.get("party"), "Customer or supplier", 20).upper()
        sites, number = self.scope(r), words(r.get("number"), "Number", 40).upper()
        family = self.family(account)
        only, same = f"(? = '' OR account IN ({marks(family)})) AND (? = '' OR customer = ?) AND (? = '' OR number = ?) AND site IN ({marks(sites)})", (account, *family, party, party, number, number, *sites)
        start, end = date_of(r.get("from"), "Start date"), date_of(r.get("to"), "End date") or "9999-12-31"
        where, values = f"FROM entries WHERE {only} AND date BETWEEN ? AND ?", (*same, start, end)
        code, turn = self.ledger(r.get("ledger"))
        side = lambda row, name: turn(saved(row[name]), row["date"], row["number"])
        total = lambda compare, date: sum(side(row, "debit") - side(row, "credit") for row in self.rows(f"SELECT number,date,debit,credit FROM entries WHERE {only} AND date {compare} ?", *same, date))
        listed = [dict(row) for row in self.rows(f"SELECT id,number,line,date,account,customer AS party,debit,credit,currency,description,source,site,(SELECT kind FROM documents WHERE documents.number = entries.source) AS kind {where} ORDER BY id DESC LIMIT ?", *values, LISTED)]
        matches = self.matches()
        return {"ledger": code, "total": self.row(f"SELECT count(*) AS n {where}", *values)["n"], "opening": text(total("<", start) if start else 0), "closing": text(total("<=", end)),
                "entries": [{**{key: row[key] for key in row if key != "id"}, **matches.get(row["id"], {"match": "", "matched": ""}), "ledgerDebit": text(side(row, "debit")), "ledgerCredit": text(side(row, "credit"))} for row in listed]}

    def balances(self, r):
        """The balance of every account, or of every customer and supplier."""
        self.need("entries.view")
        people, start, end, found = r.get("by") == "party", date_of(r.get("from"), "Start date"), date_of(r.get("to"), "End date") or "9999-12-31", {}
        sites, mains = self.scope(r), self.mains()
        for row in self.rows(f"SELECT date,account,customer AS party,debit,credit FROM entries WHERE date <= ? AND site IN ({marks(sites)}) ORDER BY account,customer", end, *sites):
            if people and not row["party"]:
                continue
            main, amount = None if people else mains.get(row["account"]), saved(row["debit"]) - saved(row["credit"])
            for account in (row["account"], main) if main else (row["account"],):
                line = found.setdefault((row["party"], account) if people else account, {"account": account, **({"under": main} if main and account != main else {}), "party": row["party"] if people else "",
                                                                                          "opening": text(0), "debit": text(0), "credit": text(0), "closing": text(0)})
                add(line, "closing", amount)
                if row["date"] < start:
                    add(line, "opening", amount)
                else:
                    add(line, "debit", saved(row["debit"]))
                    add(line, "credit", saved(row["credit"]))
        if not people:
            found = dict(sorted(found.items()))
        for line in found.values():
            named = (self.record("customers", line["party"]) or self.record("suppliers", line["party"])) if people else self.record("accounts", line["account"])
            line["name"] = named["name"] if named else ""
            if not people:
                line["type"] = self.typed_account(named)["type"] if named else ""
        return {"balances": list(found.values())}

    def group_of(self, product):
        """The group of a product, such as Grocery, which its category belongs to."""
        return (self.record("categories", (self.record("products", product) or {}).get("category") or "") or {}).get("group") or ""

    def choices(self, kind, r):
        """What a new document can be made from, with no more than the person needs to make it."""
        found = self.kind(kind)
        key, side, role = found["key"], SIDES.get(found["side"]), found["role"]
        if not self.can(f"{key}.create") and not self.can(f"{key}.modify"):
            self.need(f"{key}.create")

        def brief(document, **more):
            named = self.named(document)
            return {**{name: named[name] for name in ("number", "party", "partyName", "date", "site")}, **more}

        products, mine, held = [p for p in self.all("products") if p["active"]], self.mine(), {}
        for row in self.rows("SELECT product,site,sum(quantity) AS n FROM stock GROUP BY product,site"):
            if row["site"] in mine:
                held.setdefault(row["product"], {})[row["site"]] = text(row["n"])

        def item(p, *more):
            return {name: p[name] for name in ("code", "name", "unit", "boxUnit", "boxSize", *more)}

        def left(document, done):
            return [{"line": at, "product": line["product"], "description": line["description"], "unit": line["unit"], "left": text(saved(line["quantity"]) - saved(line[done])),
                     **({"expiry": self.record("products", line["product"])["expiry"]} if kind in ("receipt", "transfer") else {})}
                    for at, line in enumerate(document["lines"], 1) if saved(line["quantity"]) > saved(line[done])]

        if role == "till":
            return {"places": [{"site": site, "open": (self.till_of(site) or {}).get("number", ""), "opening": (self.till_last(site) or {}).get("counted", "")} for site in mine], "banks": self.banking()}
        tills = self.tills() if role in ("spend", "pay") else {}
        if role == "spend":
            usable = [row for row in map(self.typed_account, self.all("accounts")) if row["active"] and (row["type"] == "Expense" or row["code"] in [one["code"] for one in self.banks(OPENED[0])])]
            return {"tills": tills, "banks": self.banking(), "accounts": [{key: row[key] for key in ("code", "name", "type")} for row in usable], "currencies": [{"code": c["code"], "rates": c["rates"]} for c in self.all("currencies") if c["active"]]}
        if role == "stock":
            return {"products": [{**item(p, "expiry"), "held": held.get(p["code"], {})} for p in products if p["stock"]], **({"sites": [{"code": site["code"], "name": site["name"]} for site in self.all("sites") if site["active"]],
                    "from": [d for d in (brief(d, lines=left(d, "delivered"), site=d["from"], to=d["site"], partyName=(self.record("sites", d["site"]) or {}).get("name", d["site"])) for d in self.every("porder") if d.get("from") in mine and not d["closed"]) if d["lines"]]} if kind == "transfer" else {})}
        if role == "count":
            return {"products": [item(p) for p in products if p["stock"]], "categories": [{"code": c["code"], "name": c["name"], "group": c["group"]} for c in self.all("categories")], "brands": [{"code": b["code"], "name": b["name"]} for b in self.all("brands")]}
        if kind == "request":
            return {"products": [item(p) for p in products]}
        if role in ("first", "order"):
            now, taxes = today(), []
            for rule in self.all("rules"):
                if rule["active"]:
                    rates = [line["rate"] for line in self.record("taxes", rule["tax"])["rates"] if line["from"] <= now]
                    taxes.append({"rule": rule["rule"], "level": rule["level"], "tax": rule["tax"], "rate": rates[-1] if rates else text(0)})
            return {"parties": [{"code": p["code"], "name": p["name"], "taxRule": p["taxRule"], "terms": p.get("terms", ""), "blocked": p.get("credit") == "Blocked", **({"onCredit": saved(p.get("limit") or "0") > 0} if kind == "order" else {})} for p in self.all(side["parties"]) if p["active"]],
                    "terms": [{"code": t["code"], "name": t["name"]} for t in self.all("terms") if t["active"]], "prices": [one for one in self.all("prices") if one["active"]] if side["party"] == "Customer" else [],
                    "products": [{**item(p, "taxLevel", "stock"), "price": p[side["price"]], "boxPrice": p["boxPrice"] if side["price"] == "price" else "", "held": held.get(p["code"], {}), **({"group": self.group_of(p["code"])} if kind == "porder" else {})} for p in products], "taxes": taxes,
                    "currencies": [{"code": c["code"], "rates": c["rates"]} for c in self.all("currencies") if c["active"]],
                    "from": [brief(d, lines=d["lines"], **({"total": d["total"], "currency": d["currency"], "rate": d["rate"]} if d.get("total") else {})) for d in self.near(side["first"], r) if not d["order"] and not d.get("closed")] if role == "order" else []}

        if role == "pay":
            return {"from": [brief(d, total=d["total"], refund=self.balance(d) < 0, left=text(abs(self.balance(d))), currency=d["currency"]) for d in self.near(side["order"], r) if (kind != "payment" or self.seen(d) and not waits(d)) and (self.balance(d) > 0 or self.balance(d) < 0 and (kind != "payment" or self.can("credits.create")))], "tills": tills, "banks": self.banking()}
        if role == "bill":
            moved = [brief(d, role="move", order=d["order"], currency=self.load(d["order"], side["order"])["currency"], **sums(self.billed(d, self.load(d["order"], side["order"])))) for d in self.near(side["move"], r) if d["validated"] and not d["bill"] and not self.unprinted(d)]
            return {"from": [d for d in moved if saved(d["total"]) > 0] +
                            [brief(d, role="order", order=d["number"], currency=d["currency"], net=d["net"], tax=d["tax"], total=d["total"]) for d in self.near(side["order"], r) if d["category"] == DIRECT and not d["bill"]]}
        if role == "credit":
            return {"from": [brief(d, role="back", lines=[]) for d in self.near(side["back"], r) if not d["deducted"] and not d["credit"]] +
                            [d for d in (brief(d, role="bill", lines=left(d, "credited")) for d in self.near(side["bill"], r)) if d["lines"]]}
        if role == "move":
            given = [brief(d, lines=left(d, "delivered")) for d in self.near(side["order"], r) if d["category"] == NORMAL and not d["closed"] and (kind != "delivery" or self.released(d))]
        else:
            given = [brief(d, order=d["order"], invoiced=bool(d["bill"]), lines=left(d, "returned")) for d in self.near(side["move"], r) if d["validated"]]
        return {"from": [d for d in given if d["lines"]]}


from port.bank import BANK, alone  # noqa: E402
from port.figures import FIGURES, whereabouts  # noqa: E402
from port import notices  # noqa: E402  They use what is above
from port.reports import REPORTS  # noqa: E402
from port.queries import QUERIES, TABLE as QUERY_TABLE  # noqa: E402

NOTICES = {"alerts.do": notices.change, "notices.get": lambda self, r: notices.settings(self), "notices.save": notices.choose, "notices.test": lambda self, r: notices.test(self),
           "device.add": notices.add_device, "device.remove": notices.remove_device}
