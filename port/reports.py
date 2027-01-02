# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""What the figures say: stock, expiry, statements, activity, alerts, margins and the CEO table.

lib/reports.ts is the same code in TypeScript: change both together (scripts/check-flow.mjs compares them).
"""
from calendar import monthrange
from datetime import date, timedelta
import json

from port.store import AT_TILL, KINDS, LISTED, SIDES, UNIT, Refused, count, date_of, divide, flow_of, marks, money, own, saved, text, today, words

DIMENSIONS = ("region", "site", "group", "category", "brand", "subBrand", "item", "customer", "area", "rep")
NEWEST, FAST = 200, 80  # Lines shown at once; the share of the units sold that makes a product fast-moving


def goods(self):
    """Every product with the names it is grouped by."""
    categories, brands = ({row["code"]: row for row in self.all(table)} for table in ("categories", "brands"))
    return {p["code"]: {"code": p["code"], "name": p["name"], "unit": p["unit"], "boxUnit": p["boxUnit"], "boxSize": p["boxSize"], "active": p["active"], "group": categories[p["category"]]["group"], "category": p["category"],
                        "categoryName": categories[p["category"]]["name"], "brand": p["brand"], "brandName": brands[p["brand"]]["name"] if p["brand"] else "", "subBrand": p["subBrand"], "stock": p["stock"], "minimums": p["minimums"], "purchasePrice": p["purchasePrice"]}
            for p in self.all("products")}


def away(days):
    return (date.today() + timedelta(days=days)).isoformat()


def label(p):
    return {key: p[key] for key in ("code", "name", "unit", "boxUnit", "boxSize", "active", "group", "category", "categoryName", "brand", "brandName", "subBrand")}


def period(r):
    return date_of(r.get("from"), "Start date"), date_of(r.get("to"), "End date") or "9999-12-31"


def held(self, sites):
    return {(row["product"], row["site"]): row["n"] for row in self.rows(f"SELECT product,site,sum(quantity) AS n FROM stock WHERE site IN ({marks(sites)}) GROUP BY product,site", *sites)}


def promised(self, sites):
    """What customers ordered and did not get yet, and what suppliers still have to bring, in units."""
    ordered, coming = {}, {}
    for kind, found in (("order", ordered), ("porder", coming), ("delivery", ordered)):
        more = f" OR json_extract(payload,'$.from') IN ({marks(sites)})" if kind == "porder" else ""
        for row in self.rows(f"SELECT payload FROM documents WHERE kind = ? AND (site IN ({marks(sites)}){more})", kind, *sites, *(sites if more else [])):
            document = json.loads(row["payload"])
            if document["validated"] if kind == "delivery" else document["closed"] or document["category"] == "Direct invoicing":
                continue
            for line in document["lines"]:
                for site, sums in ((document["site"], found), (document.get("from"), ordered)):  # What a branch ordered from the head office comes to the branch, and is ordered at the head office
                    if site in sites:
                        key = line["product"], site
                        sums[key] = sums.get(key, 0) + (saved(line["quantity"]) - (0 if kind == "delivery" else saved(line["delivered"]))) * line["size"]
    return ordered, coming


def stock_list(self, r):
    self.need("stock.view")
    sites, rows = self.scope(r), []
    there, (ordered, coming) = held(self, sites), promised(self, sites)
    for p in goods(self).values():
        for site in sites if p["stock"] else []:
            quantity, least = there.get((p["code"], site), 0), saved(p["minimums"].get(site, "0"))
            rows.append({**label(p), "site": site, "quantity": text(quantity), "minimum": text(least), "short": text(least - quantity) if quantity < least else "",
                         "ordered": text(ordered.get((p["code"], site), 0)), "coming": text(coming.get((p["code"], site), 0)), "available": text(quantity - ordered.get((p["code"], site), 0))})
    return {"stock": rows}


def batches(self, sites, until):
    return self.rows(f"SELECT product,site,lot,expiry,quantity FROM stock WHERE quantity > 0 AND expiry <> '' AND expiry <= ? AND site IN ({marks(sites)}) ORDER BY expiry,product,site,lot", until, *sites)


def expiry(self, r):
    """Batches that have expired or will within this many days."""
    self.need("stock.view")
    sites, days, products, rows = self.scope(r), count(r.get("days") or str(self.company["expiryDays"]), "Days", 0, 36500), goods(self), []
    for row in batches(self, sites, (date.today() + timedelta(days=days)).isoformat()):
        p = products[row["product"]]
        line = {**label(p), "site": row["site"], "lot": row["lot"], "expiry": row["expiry"], "days": (date.fromisoformat(row["expiry"]) - date.today()).days, "quantity": text(row["quantity"])}
        if self.can("margins.view"):
            line["value"] = text(divide(row["quantity"] * self.cost(p, row["site"]), UNIT))
        rows.append(line)
    return {"batches": rows, "days": days}


def speed(self, r):
    """Fast-moving goods make the first 80% of the units sold in the period. Dormant goods are in stock and none were sold."""
    self.need("stock.view")
    sites, (start, end), there = self.scope(r), period(r), {}
    for (product, _), quantity in held(self, sites).items():
        there[product] = there.get(product, 0) + quantity
    where = f"FROM sales WHERE site IN ({marks(sites)})"
    sold = {row["product"]: row["n"] for row in self.rows(f"SELECT product,sum(quantity) AS n {where} AND date BETWEEN ? AND ? GROUP BY product", *sites, start, end)}
    last = {row["product"]: row["d"] for row in self.rows(f"SELECT product,max(date) AS d {where} AND kind = 'invoice' GROUP BY product", *sites)}
    found = sorted((p for p in goods(self).values() if p["stock"]), key=lambda p: (-sold.get(p["code"], 0), p["code"]))
    total, run, rows = sum(max(sold.get(p["code"], 0), 0) for p in found), 0, []
    for p in found:
        quantity, stock = sold.get(p["code"], 0), there.get(p["code"], 0)
        state = ("Fast" if run * 100 < total * FAST else "Slow") if quantity > 0 else "Dormant" if stock > 0 else "Not in stock"
        run += max(quantity, 0)
        rows.append({**label(p), "sold": text(quantity), "quantity": text(stock), "last": last.get(p["code"], ""), "state": state})
    return {"products": rows}


def chain_of(self, customer):
    """A chain, its head first and then its shops, or the one customer who is in none."""
    head, everyone = customer.get("chain") or customer["code"], self.all("customers")
    return [one for one in everyone if one["code"] == head] + [one for one in everyone if one.get("chain") == head]


def statement(self, r):
    """What a customer, or with `chain` all shops of its chain, was invoiced and paid, from the posted journals."""
    self.need("statements.view")
    party = words(r.get("party"), "Customer", 20, True).upper()
    customer, (start, end), sites = self.record("customers", party), period(r), self.scope(r)
    if not customer:
        raise Refused(f"Customer {party} does not exist")
    company = self.company
    everyone = chain_of(self, customer) if r.get("chain") is True else [customer]
    codes, names = [one["code"] for one in everyone], {one["code"]: one["name"] for one in everyone}
    both = [one for one in codes if self.record("suppliers", one)] if company["supplierAccount"] != company["customerAccount"] else []
    apart = f" AND NOT (account = ? AND customer IN ({marks(both)}))" if both else ""
    where, values = f"FROM entries WHERE customer IN ({marks(codes)}){apart} AND site IN ({marks(sites)})", (*codes, *([company["supplierAccount"], *both] if both else []), *sites)
    opening = sum(saved(row["debit"]) - saved(row["credit"]) for row in self.rows(f"SELECT debit,credit {where} AND date < ?", *values, start))
    balance, lines = opening, []
    for row in self.rows(f"SELECT date,number,site,description,source,debit,credit,customer,(SELECT kind FROM documents WHERE documents.number = entries.source) AS kind {where} AND date BETWEEN ? AND ? ORDER BY date,id", *values, start, end):
        balance += saved(row["debit"]) - saved(row["credit"])
        line = dict(row)
        shop = line.pop("customer")
        lines.append({**line, "balance": text(balance), **({"party": shop, "partyName": names[shop]} if len(everyone) > 1 else {})})
    waiting = self.row(f"SELECT count(*) AS n FROM documents WHERE customer IN ({marks(codes)}) AND kind IN ('invoice','credit','payment') AND json_extract(payload,'$.posted') = 0 AND date <= ? AND site IN ({marks(sites)})", *codes, end, *sites)["n"]
    return {"customer": {key: everyone[0][key] for key in ("code", "name", "phone", "email", "address", "taxNumber")}, "opening": text(opening), "lines": lines, "closing": text(balance), "unposted": waiting}


def aged(self, r):
    """What is still to pay on every posted invoice, by how long it is overdue. A payment goes to the invoices of its order, the first due first; what is left of it is an advance."""
    self.need("credit.view")
    supplier, at, sites = r.get("by") == "supplier", date_of(r.get("date"), "Date") or today(), self.scope(r)
    table, bill, credit, pay = ("suppliers", "pinvoice", "pcredit", "ppayment") if supplier else ("customers", "invoice", "credit", "payment")
    orders, items, unposted = {}, [], 0
    for row in self.rows(f"SELECT payload FROM documents WHERE kind IN (?, ?, ?) AND date <= ? AND site IN ({marks(sites)}) ORDER BY kind = ? DESC, id", bill, credit, pay, at, *sites, bill):
        d = json.loads(row["payload"])
        if not d["posted"]:
            unposted += 1
            continue
        order = orders.setdefault(d["order"], {"party": d["party"], "site": d["site"], "date": d["date"], "bills": {}, "paid": 0})
        worth = own(saved(d["amount"]), d["rate"]) if d["kind"] == pay else own(saved(d["net"]), d["rate"]) + own(saved(d["tax"]), d["rate"])
        if d["kind"] == bill:
            order["bills"][d["number"]] = {"number": d["number"], "kind": bill, "party": d["party"], "site": d["site"], "date": d["date"], "due": d.get("due") or d["date"], "amount": worth, "open": worth}
        elif d["kind"] == credit and d["bill"] in order["bills"]:
            order["bills"][d["bill"]]["open"] -= worth
        else:
            order["paid"] += -worth if d.get("refund") else worth
    for number, order in orders.items():
        left = order["paid"]
        for one in order["bills"].values():
            if one["open"] < 0:
                left, one["open"] = left - one["open"], 0
        for one in sorted(order["bills"].values(), key=lambda one: (one["due"], one["number"])):
            part = max(0, min(left, one["open"]))
            left, one["open"] = left - part, one["open"] - part
            if one["open"]:
                items.append(one)
        if left:
            items.append({"number": number, "kind": "porder" if supplier else "order", "party": order["party"], "site": order["site"], "date": order["date"], "due": "", "amount": -left, "open": -left})
    control, split = self.company["supplierAccount"], self.company["supplierAccount"] != self.company["customerAccount"]
    for row in self.rows(f"SELECT number,date,account,customer,debit,credit,site FROM entries WHERE source = '' AND customer <> '' AND date <= ? AND site IN ({marks(sites)}) ORDER BY id", at, *sites):
        both = self.record("customers", row["customer"]) and self.record("suppliers", row["customer"])
        if (split and row["account"] == control) == supplier if both else self.record(table, row["customer"]):
            worth = (saved(row["debit"]) - saved(row["credit"])) * (-1 if supplier else 1)
            items.append({"number": row["number"], "kind": "entry", "party": row["customer"], "site": row["site"], "date": row["date"], "due": row["date"], "amount": worth, "open": worth})
    parties = {}
    for one in items:
        days = (date.fromisoformat(at) - date.fromisoformat(one["due"])).days if one["due"] else 0
        part = "advance" if not one["due"] else "later" if days <= 0 else "d30" if days <= 30 else "d60" if days <= 60 else "d90" if days <= 90 else "over"
        party = parties.setdefault(one["party"], {"later": 0, "d30": 0, "d60": 0, "d90": 0, "over": 0, "advance": 0, "total": 0})
        party[part], party["total"] = party[part] + one["open"], party["total"] + one["open"]
        one |= {"days": max(days, 0), "partyName": self.record(table, one["party"])["name"], "amount": text(one["amount"]), "open": text(one["open"])}
    return {"items": sorted(items, key=lambda one: (one["due"], one["number"])), "unposted": unposted, "date": at,
            "parties": [{"party": code, "partyName": self.record(table, code)["name"], "phone": self.record(table, code).get("phone") or "", **{key: text(value) for key, value in found.items()}} for code, found in sorted(parties.items())]}


def cash_customer(self, r):
    """What came in from each customer against all that was ordered. A payment is money on their account, so it counts below 0, and the two come to nothing once
    every order is paid. What is left is the difference, below 0 when the customer still has to pay and above it when more came in than was ordered."""
    self.need("credit.view")
    sites, at, party = self.scope(r), today(), words(r.get("party"), "Customer", 20).upper()
    sums, lines, orders = {}, [], {}

    def of(site, code):
        return sums.setdefault((site, code), {"site": site, "party": code, "ar": 0, "orders": 0})

    def put(kind, d, amount, pending, state):
        lines.append({"kind": kind, "number": d["number"], "date": d["date"], "site": d["site"], "party": d["party"], "order": d.get("order") or "", "method": d.get("method") or "", "by": d.get("createdBy") or "", "amount": text(amount), "pending": pending, "state": state})

    for one in aged(self, {**r, "by": "customer", "date": ""})["items"]:
        if one["kind"] != "entry" or party and one["party"] != party:
            continue
        of(one["site"], one["party"])["ar"] += saved(one["open"])
        put("entry", one, saved(one["open"]), saved(one["open"]), "By hand")
    for row in self.rows(f"SELECT payload FROM documents WHERE kind IN ('order','payment') AND site IN ({marks(sites)}){' AND customer = ?' if party else ''} ORDER BY kind = 'order' DESC, id", *sites, *([party] if party else [])):
        d = json.loads(row["payload"])
        found = of(d["site"], d["party"])
        if d["kind"] == "order":
            worth = own(saved(d["total"]) - saved(d["reduced"]), d["rate"])
            orders[d["number"]] = {"d": d, "worth": worth, "left": worth}
            found["orders"] += worth
            continue
        paid, counts = own(saved(d["amount"]), d["rate"]) * (-1 if d.get("refund") else 1), d["posted"] and d["date"] <= at
        orders[d["order"]]["left"] -= paid
        if counts:
            found["ar"] -= paid
        put("payment", d, -paid, 0 if counts else paid, "Received" if counts else "Dated later" if d["posted"] else "Not posted")
    for one in orders.values():
        put("order", one["d"], one["worth"], one["left"], "To be paid" if one["left"] > 0 else "To be refunded" if one["left"] < 0 else "Paid")

    def name(code):
        return (self.record("customers", code) or {}).get("name", "")

    times = {row["number"]: (row["id"], row["time"]) for row in self.rows(f"SELECT number,min(time) AS time,min(id) AS id FROM events WHERE type = 'Created' AND site IN ({marks(sites)}) GROUP BY number", *sites)}
    shown = [{**row, "time": times.get(row["number"], (0, 0))[1], "partyName": name(row["party"])} for row in sorted(lines, key=lambda row: (row["date"], times.get(row["number"], (0, 0))[0], row["number"]))]
    written = lambda rows: [{**row, "pending": text(row["pending"])} for row in rows]
    return {"customers": [{"site": one["site"], "party": one["party"], "partyName": name(one["party"]), "ar": text(one["ar"]), "orders": text(one["orders"]), "difference": text(-one["ar"] - one["orders"])} for _, one in sorted(sums.items())],
            "pending": written(row for row in shown if row["pending"]), **({"lines": written(shown)} if r.get("lines") is True else {})}


def reconcile(self, r):
    """Every income, expense and tax account: what its journals say against the posted documents behind them and what was entered by hand, and the
    tax by its rate against the rate of its day. Income and tax to pay count as credits, so all of them read as amounts above 0."""
    self.need("entries.view")
    sites, (start, end), company = self.scope(r), period(r), self.company
    taxes, values, rows, waiting, rates = [company[side["tax"]] for side in SIDES.values() if company[side["tax"]]], (start, end, *sites), {}, [], {}
    for account in map(self.typed_account, self.all("accounts")):
        if account["type"] in ("Income", "Expense") or account["code"] in taxes:
            rows[account["code"]] = {"account": account["code"], "name": account["name"], "type": "Tax" if account["code"] in taxes else account["type"], "way": 1 if account["type"] in ("Expense", "Asset") else -1, "active": account["active"],
                                     "ledger": 0, "hand": 0, "documents": 0, "tax": 0, "waiting": 0, "queries": 0}

    def put(code, key, amount):
        if code in rows:
            rows[code][key] += amount * rows[code]["way"]

    for row in self.rows(f"SELECT account,debit,credit,source FROM entries WHERE date BETWEEN ? AND ? AND site IN ({marks(sites)})", *values):
        amount = saved(row["debit"]) - saved(row["credit"])
        put(row["account"], "ledger", amount)
        if not row["source"]:
            put(row["account"], "hand", amount)
    for row in self.rows(f"SELECT payload FROM documents WHERE kind IN ('invoice','credit','pinvoice','pcredit','expense') AND date BETWEEN ? AND ? AND site IN ({marks(sites)}) ORDER BY id", *values):
        d = json.loads(row["payload"])
        side = next((one for one in SIDES.values() if d["kind"] in (one["bill"], one["credit"])), None)
        code, net = company[side["trade"]] if side else d["account"], own(saved(d["net"] if side else d["amount"]), d["rate"])
        tax, sign = own(saved(d["tax"]), d["rate"]) if side else 0, 1 if not side or d["kind"] in ("credit", "pinvoice") else -1
        if not d["posted"]:
            if side or code in rows:
                waiting.append({"kind": d["kind"], "number": d["number"], "date": d["date"], "site": d["site"], "party": d.get("party") or "", "partyName": self.named(d).get("partyName") or "", "account": code, "amount": text(net), "tax": text(tax)})
                if code in rows:
                    rows[code]["waiting"] += 1
            continue
        put(code, "documents", net * sign)
        put(code, "tax", tax * sign)
        if not side:
            continue
        put(company[side["tax"]], "documents", tax * sign)
        way = -1 if d["kind"] in ("credit", "pcredit") else 1
        for line in d["lines"]:
            amount, name = saved(line["amount"]), line.get("tax") or ""
            known = self.record("taxes", name) if name else None
            started = [one["rate"] for one in known["rates"] if one["from"] <= d["date"]] if known else []
            found = rates.setdefault((side["party"], name, line["rate"]), {"side": "Sales" if side["party"] == "Customer" else "Purchases", "tax": name, "name": known["name"] if known else "", "rate": line["rate"], "net": 0, "due": 0, "charged": 0})
            found["net"] += own(amount, d["rate"]) * way
            found["due"] += own(divide(amount * (saved(started[-1]) if started else 0), 100 * UNIT), d["rate"]) * way
            found["charged"] += own(saved(line["taxAmount"]), d["rate"]) * way
    for row in self.rows("SELECT payload FROM queries"):
        q = json.loads(row["payload"])
        if q["account"] in rows and q["state"] != "Closed" and q["site"] in sites:
            rows[q["account"]]["queries"] += 1
    order, sums = ("Income", "Expense", "Tax"), ("ledger", "hand", "documents", "tax")
    return {"accounts": [{**{key: value for key, value in row.items() if key not in ("way", "active", *sums)}, **{key: text(row[key]) for key in sums}, "difference": text(row["ledger"] - row["hand"] - row["documents"])}
                         for row in sorted(rows.values(), key=lambda row: (order.index(row["type"]), row["account"])) if row["active"] or row["ledger"] or row["documents"]],
            "taxes": [{**row, "net": text(row["net"]), "due": text(row["due"]), "charged": text(row["charged"]), "difference": text(row["charged"] - row["due"])} for row in sorted(rates.values(), key=lambda row: (row["side"] != "Sales", row["tax"], row["rate"]))],
            "waiting": waiting}


def credit(self, r):
    """Where one customer stands against the authorised credit."""
    self.need("credit.view")
    party = words(r.get("party"), "Customer", 20, True).upper()
    customer = self.record("customers", party)
    if not customer:
        raise Refused(f"Customer {party} does not exist")
    used, coming = self.credit_of(party)
    limit = saved(customer.get("limit", "0"))
    return {"credit": customer.get("credit", "Free"), "limit": text(limit), "used": text(used), "coming": text(coming), "left": text(limit - used)}


def daily(self, r):
    """How many invoices each branch issued on each day, and their value without tax."""
    self.need("invoices.view")
    sites, (start, end) = self.scope(r), period(r)
    where, values = f"kind = 'invoice' AND date BETWEEN ? AND ? AND site IN ({marks(sites)}) GROUP BY date,site", (start, end, *sites)
    net = {(row["date"], row["site"]): row["n"] for row in self.rows(f"SELECT date,site,sum(net) AS n FROM sales WHERE {where}", *values)}
    return {"days": [{"date": row["date"], "site": row["site"], "count": row["n"], "net": text(net.get((row["date"], row["site"]), 0))}
                     for row in self.rows(f"SELECT date,site,count(*) AS n FROM documents WHERE {where} ORDER BY date DESC,site", *values)]}


def told(self, row):
    party = self.record("customers", row["party"]) or self.record("suppliers", row["party"])
    return {**dict(row), "partyName": party["name"] if party else ""}


def activity(self, r):
    """Everything that was made, changed, validated, posted, approved or deleted."""
    self.need("activity.view")
    sites, (start, end) = self.scope(r), period(r)
    where, values = f"FROM events WHERE date BETWEEN ? AND ? AND site IN ({marks(sites)})", (start, end, *sites)
    return {"total": self.row(f"SELECT count(*) AS n {where}", *values)["n"], "events": [told(self, row) for row in self.rows(f"SELECT * {where} ORDER BY id DESC LIMIT ?", *values, LISTED)]}


def pending(self, sites):
    """What needs doing now: goods that expire, stock that is too low, and discounts to approve."""
    now = {"expired": 0, "expiring": 0, "short": 0, "discounts": 0, "branches": 0}
    if self.can("stock.view"):
        for row in batches(self, sites, away(self.company["expiryDays"])):
            now["expired" if row["expiry"] < today() else "expiring"] += 1
        there = held(self, sites)
        now["short"] = sum(there.get((p["code"], site), 0) < saved(least) for p in self.all("products") if p["active"] for site, least in p["minimums"].items() if site in sites)
    if self.can("discounts.validate"):
        now["discounts"] = self.row(f"SELECT count(*) AS n FROM documents WHERE kind IN ('order','invoice') AND json_extract(payload,'$.askedDiscount.state') = 'Waiting' AND site IN ({marks(sites)})", *sites)["n"]
    if self.can("transfers.create"):
        now["branches"] = self.row(f"SELECT count(*) AS n FROM documents WHERE kind = 'porder' AND json_extract(payload,'$.from') IN ({marks(sites)}) AND {WAITING[0][2]}", *sites)["n"]
    return now


def discounts(self, r):
    self.need("discounts.view")
    sites, (start, end) = self.scope(r), period(r)
    rows = self.rows(f"SELECT payload FROM documents WHERE kind IN ('order','invoice') AND json_extract(payload,'$.askedDiscount.state') IS NOT NULL AND date BETWEEN ? AND ? AND site IN ({marks(sites)}) ORDER BY id DESC LIMIT ?", start, end, *sites, LISTED)
    return {"documents": [self.named(json.loads(row["payload"])) for row in rows]}


def sales_table(self, r):
    """Sales by branch, product and month, for the CEO table. The page does the picking and adding up."""
    self.need("ceo.view")
    sites, (start, end), products, customers = self.scope(r), period(r), goods(self), chosen(r).get("customer")
    more = f" AND customer IN ({marks(customers)})" if customers else ""
    rows = self.rows(f"SELECT site,product,substr(date,1,7) AS month,sum(net) AS net,sum(quantity) AS quantity FROM sales WHERE date BETWEEN ? AND ? AND site IN ({marks(sites)}){more} GROUP BY site,product,month ORDER BY site,product,month", start, end, *sites, *(customers or []))
    used = {row["product"] for row in rows}
    return {"products": [label(p) for p in products.values() if p["code"] in used], "rows": [[row["site"], row["product"], row["month"], text(row["net"]), text(row["quantity"])] for row in rows]}


def chosen(r):
    """The values picked for each dimension."""
    given, found = r.get("filters") or {}, {}
    if not isinstance(given, dict):
        raise Refused("Unknown filter")
    for key, values in given.items():
        if key not in DIMENSIONS or not isinstance(values, list) or len(values) > 2000 or any(not isinstance(value, str) for value in values):
            raise Refused("Unknown filter")
        if values:
            found[key] = values
    return found


def sales_detail(self, r):
    """Sales, and margins for those who may see them, by any dimension or over time, next to the same days a year before."""
    if not self.can("ceo.view"):
        self.need("margins.view")
    by, margins, sites, (start, end) = r.get("by"), self.can("margins.view"), self.scope(r), period(r)
    if by not in (*DIMENSIONS, "month", "day", "lines"):
        raise Refused("Unknown column")
    picked, products, places, people = chosen(r), goods(self), {site["code"]: site for site in self.all("sites")}, {one["code"]: one for one in self.all("customers")}

    def values_of(row):
        p, site = products[row["product"]], places[row["site"]]
        return {"region": site["region"], "site": site["code"], "group": p["group"], "category": p["category"], "brand": p["brand"], "subBrand": p["subBrand"], "item": p["code"], "customer": row["customer"], **{key: (people.get(row["customer"]) or {}).get(key) or "" for key in ("area", "rep")}}

    def name_of(key, row):
        p = products[row["product"]]
        if by == "customer":
            found = self.record("customers", key)
            return found["name"] if found else key
        return {"site": places[row["site"]]["name"], "category": p["categoryName"], "brand": p["brandName"], "item": p["name"]}.get(by, key)

    def allowed(row):
        values = values_of(row)
        return all(values[key] in wanted for key, wanted in picked.items())

    where = f"FROM sales WHERE date BETWEEN ? AND ? AND site IN ({marks(sites)})"

    def collect(first, last, name, found, total):
        part = {"month": "substr(date,1,7)", "day": "date"}.get(by, "''")
        for row in self.rows(f"SELECT site,product,customer,{part} AS part,sum(net) AS net,sum(quantity) AS quantity,sum(cost) AS cost,sum(CASE WHEN cost = 0 AND quantity <> 0 THEN net ELSE 0 END) AS bare {where} GROUP BY site,product,customer,part ORDER BY site,product,customer,part", first, last, *sites):
            if not allowed(row):
                continue
            key = "" if by == "lines" else row["part"] if by in ("month", "day") else values_of(row)[by]
            if name == "before" and by in ("month", "day"):  # A month or day stands next to the same one a year before
                key = f"{int(key[:4]) + 1}{'-02-28' if key[4:] == '-02-29' else key[4:]}"
            if key not in found:
                found[key] = {"key": key, "name": key if by in ("month", "day", "lines") else name_of(key, row), **{f"{when}{what}": 0 for when in ("now", "before") for what in ("Net", "Quantity", "Cost", "Bare")}, "customers": set()}
            for line in (found[key], total):
                for what in ("net", "quantity", "cost", "bare"):
                    line[f"{name}{what.capitalize()}"] += row[what]
                if name == "now" and row["net"] > 0:
                    line["customers"].add(row["customer"])

    total = {"key": "", "name": "Total", **{f"{when}{what}": 0 for when in ("now", "before") for what in ("Net", "Quantity", "Cost", "Bare")}, "customers": set()}
    found = {}
    collect(start, end, "now", found, total)
    before = (year_before(start), year_before(end)) if start and r.get("to") else ("", "")
    if before[0]:
        collect(*before, "before", found, total)

    def shown(line):
        return {"key": line["key"], "name": line["name"], "net": text(line["nowNet"]), "quantity": text(line["nowQuantity"]), "beforeNet": text(line["beforeNet"]), "beforeQuantity": text(line["beforeQuantity"]), "customers": len(line["customers"]),
                **({"cost": text(line["nowCost"]), "margin": text(line["nowNet"] - line["nowCost"]), "bare": text(line["nowBare"])} if margins else {})}

    answer = {"total": shown(total), "beforeFrom": before[0], "beforeTo": before[1]}
    if by != "lines":
        rows = sorted(found.values(), key=(lambda line: line["key"]) if by in ("month", "day") else lambda line: (-line["nowNet"], line["key"]))
        return {**answer, "rows": [shown(line) for line in rows]}
    lines, n = [], 0
    for row in self.db.execute(f"SELECT number,line,kind,date,site,product,customer,quantity,net,cost {where} ORDER BY date DESC,number DESC,line", (start, end, *sites)):
        if allowed(row):
            n += 1
            if n <= NEWEST:
                customer = self.record("customers", row["customer"])
                lines.append({"number": row["number"], "line": row["line"], "kind": row["kind"], "date": row["date"], "site": row["site"], "product": row["product"], "name": products[row["product"]]["name"], "customer": row["customer"],
                              "customerName": customer["name"] if customer else "", "quantity": text(row["quantity"]), "net": text(row["net"]), **({"cost": text(row["cost"])} if margins else {})})
    return {**answer, "lines": lines, "count": n}


def cashiers(self, r):
    """What each cashier took and paid out in a period, by the way it was paid, and their cash registers. Without the right to close the registers of others, only one's own."""
    self.need("registers.view")
    sites, span, everyone, me = self.scope(r), period(r), self.can("registers.modify"), self.user["username"]
    found, sums, people = {}, {}, {row["username"]: row["name"] for row in self.rows("SELECT username,name FROM users")}
    names = {"Cash": "cash", "Bank transfer": "bank", "Card": "card", "POS1": "card", "POS2": "card", "POS3": "card", "Cheque": "cheque"}
    for row in self.rows(f"SELECT payload FROM documents WHERE kind IN ('payment','ppayment','expense') AND date BETWEEN ? AND ? AND site IN ({marks(sites)}) ORDER BY id", *span, *sites):
        d = json.loads(row["payload"])
        if not everyone and d["createdBy"] != me:
            continue
        key, flow, cash = (d["createdBy"], d["site"]), flow_of(d), d.get("method") == "Cash"
        line = found.setdefault(key, {"user": d["createdBy"], "name": people.get(d["createdBy"]) or d["createdBy"], "site": d["site"], "count": 0})
        total = sums.setdefault(key, dict.fromkeys(("cash", "bank", "card", "cheque", "total", "out", "cashOut", "left"), 0))
        if flow > 0:
            line["count"] += 1
            total[names[d.get("method") or "Bank transfer"]] += flow
            total["total"] += flow
        else:
            total["out"] -= flow
            total["cashOut"] -= flow if cash else 0
        total["left"] += flow if cash else 0
    registers = [json.loads(row["payload"]) for row in self.rows(f"SELECT payload FROM documents WHERE kind = 'register' AND date BETWEEN ? AND ? AND site IN ({marks(sites)}) ORDER BY id DESC LIMIT ?", *span, *sites, LISTED)]
    # Every order of the period with what was paid on it, by the way it was paid, in the company's currency. One's own are those one made or took a payment on.
    ways, paid = {"Cash": "cash", "Bank transfer": "bank", "Cheque": "cheque", "Card": "pos", "POS1": "pos1", "POS2": "pos2", "POS3": "pos3"}, {}
    totals, orders = dict.fromkeys(("order", *ways.values(), "paid"), 0), []
    for row in self.rows("SELECT payload FROM documents WHERE kind = 'payment' AND json_extract(payload,'$.order') IN (SELECT number FROM documents WHERE kind = 'order' AND date BETWEEN ? AND ?) ORDER BY id", *span):
        d = json.loads(row["payload"])
        paid.setdefault(d["order"], []).append(d)
    for row in self.rows(f"SELECT payload FROM documents WHERE kind = 'order' AND date BETWEEN ? AND ? AND site IN ({marks(sites)}) ORDER BY id", *span, *sites):
        d = json.loads(row["payload"])
        taken = paid.get(d["number"], [])
        if not (everyone or d["createdBy"] == me or any(one["createdBy"] == me for one in taken)):
            continue
        total = {**dict.fromkeys(totals, 0), "order": own(saved(d["total"]), d["rate"])}
        for one in taken:
            flow = flow_of(one)
            total[ways[one.get("method") or "Bank transfer"]] += flow
            total["paid"] += flow
        totals = {name: totals[name] + total[name] for name in totals}
        orders.append({"number": d["number"], "site": d["site"], "phone": (self.record("customers", d["party"]) or {}).get("phone") or "", "date": d["date"], "user": d["createdBy"], **{name: text(value) for name, value in total.items()}})
    return {"orders": orders, "totals": {name: text(value) for name, value in totals.items()},
            "cashiers": [{**found[key], **{name: text(value) for name, value in sums[key].items()}} for key in sorted(found)],
            "registers": [{**d, "name": people.get(d["createdBy"]) or d["createdBy"]} for d in registers if everyone or d["createdBy"] == me]}


def balance_of(self, account, sites):
    """The balance of one account in the posted journals, with those under it."""
    family = self.family(account)
    return sum(saved(row["debit"]) - saved(row["credit"]) for row in self.rows(f"SELECT debit,credit FROM entries WHERE account IN ({marks(family)}) AND site IN ({marks(sites)})", *family, *sites))


def best(self, by, table, most, start, end, sites, party=""):
    rows = self.rows(f"SELECT {by} AS code,sum(net) AS net,sum(quantity) AS quantity FROM sales WHERE date BETWEEN ? AND ? AND (? = '' OR customer = ?) AND site IN ({marks(sites)}) GROUP BY {by} ORDER BY sum(net) DESC,{by} LIMIT ?", start, end, party, party, *sites, most)
    return [{"code": row["code"], "name": (self.record(table, row["code"]) or {}).get("name", ""), "net": text(row["net"]), "quantity": text(row["quantity"])} for row in rows]


WAITING = (
    ("deliveries.create", "order", "json_extract(payload,'$.category') <> 'Direct invoicing' AND json_extract(payload,'$.closed') = 0 AND EXISTS (SELECT 1 FROM json_each(payload,'$.lines') WHERE CAST(json_extract(value,'$.delivered') AS REAL) < CAST(json_extract(value,'$.quantity') AS REAL))"),
    ("deliveries.validate", "delivery", "json_extract(payload,'$.validated') = 0"),
    ("invoices.create", "delivery", "json_extract(payload,'$.validated') = 1 AND json_extract(payload,'$.bill') = '' AND EXISTS (SELECT 1 FROM json_each(payload,'$.lines') WHERE CAST(json_extract(value,'$.deducted') AS REAL) < CAST(json_extract(value,'$.quantity') AS REAL))"),
    ("invoices.post", "invoice", "json_extract(payload,'$.posted') = 0"), ("payments.post", "payment", "json_extract(payload,'$.posted') = 0"), ("expenses.post", "expense", "json_extract(payload,'$.posted') = 0"),
    ("registers.modify", "register", "json_extract(payload,'$.state') = 'Open'"))


LATE, UNDONE, TO_BILL = "json_extract(payload,'$.posted') = 0", WAITING[0][2], WAITING[2][2]
# The lists beside the home page: what waits for its next step, by the same rules as the dashboards
WAITS = {
    "orders": ("order", "orders.view", UNDONE), "validate": ("delivery", "deliveries.view", WAITING[1][2]), "billing": ("delivery", "deliveries.view", TO_BILL), "posting": ("invoice", "invoices.view", LATE),
    "discounts": ("order invoice", "discounts.view", "json_extract(payload,'$.askedDiscount.state') = 'Waiting'"),
    "returns": ("return", "returns.view", "json_extract(payload,'$.credit') = '' AND json_extract(payload,'$.deducted') = 0"), "payments": ("payment", "payments.view", LATE),
    "requests": ("request", "requests.view", "json_extract(payload,'$.order') = '' AND coalesce(json_extract(payload,'$.closed'),0) = 0"), "arriving": ("porder", "porders.view", UNDONE), "bills": ("receipt", "receipts.view", TO_BILL),
    "transfers": ("porder", "transfers.create", UNDONE)}
ACTS = {"transfers": "json_extract(payload,'$.from')"}  # Where the branch stands that has to act, when it is not the document's own


def waiting(self, r):
    """How many wait in each list, and the documents of one of them, the oldest first."""
    sites, name = self.scope(r), r.get("list") or ""
    if name and (not isinstance(name, str) or name not in WAITS):
        raise Refused("Unknown list")
    if name:
        self.need(WAITS[name][1])
    found = {key: self.row(f"SELECT count(*) AS n FROM documents WHERE kind IN ({marks(kind.split())}) AND {test} AND {ACTS.get(key, 'site')} IN ({marks(sites)})", *kind.split(), *sites)["n"] for key, (kind, permission, test) in WAITS.items() if self.can(permission)}
    if self.can("credit.view"):  # The customers whose payments and orders differ
        found["cash"] = sum(1 for row in cash_customer(self, {"sites": r.get("sites")})["customers"] if saved(row["difference"]))
    rows = self.rows(f"SELECT payload FROM documents WHERE kind IN ({marks(WAITS[name][0].split())}) AND {WAITS[name][2]} AND {ACTS.get(name, 'site')} IN ({marks(sites)}) ORDER BY date,id LIMIT ?", *WAITS[name][0].split(), *sites, LISTED) if name else []
    return {"counts": found, "documents": [self.named(json.loads(row["payload"])) for row in rows]}


def by_currency(self, r):
    """The balance of every account by currency: before the dates, in them and after them, in the company's currency and in one to compare with."""
    self.need("entries.view")
    sites, (start, end) = self.scope(r), period(r)
    if start > end:
        raise Refused("The end date is before the start date")
    control, pattern, exchange = words(r.get("control"), "Control", 20).upper(), words(r.get("filter"), "Filter", 20).upper(), words(r.get("exchange"), "Exchange currency", 3).upper()
    divisor = count(r.get("divisor") or "0", "Divisor", 0, 999999999) or 1
    mine = self.company["currency"]
    rate = (UNIT if exchange == mine else saved(self.rate_for(exchange, min(end, today())))) if exchange else 0
    parts = pattern.split("*")

    def fits(code):
        at = 0
        for index, part in enumerate(parts):
            found = code.find(part, at) if index else 0 if code.startswith(part) else -1
            if found < 0:
                return False
            at = found + len(part)
        return len(parts) == 1 or code.endswith(parts[-1])

    (ledger, turned), sums, controls, mains = self.ledger(r.get("ledger")), {}, {}, self.mains()
    nothing = lambda: {"opening": 0, "debit": 0, "credit": 0}
    for row in self.rows(f"SELECT number,date,account,customer AS party,debit,credit,currency FROM entries WHERE date <= ? AND site IN ({marks(sites)}) ORDER BY account,currency,id", end, *sites):
        if row["party"]:
            controls[row["account"]] = True
        for account in (row["account"], mains[row["account"]]) if row["account"] in mains else (row["account"],):
            if control and account != control or not fits(account):
                continue
            line, plus, minus = sums.setdefault((account, row["currency"]), (nothing(), nothing())), saved(row["debit"]), saved(row["credit"])
            for to, debit, credit in ((line[0], plus, minus), (line[1], turned(plus, row["date"], row["number"]), turned(minus, row["date"], row["number"]))):
                if row["date"] < start:
                    to["opening"] += debit - credit
                else:
                    to["debit"] += debit
                    to["credit"] += credit
    figures = lambda line, turn: {name: text(turn(value)) for name, value in line.items()}
    named = lambda code: (self.record("accounts", code) or {}).get("name", "")
    return {"currency": mine, "ledger": ledger, "exchange": exchange, "limited": len(self.mine()) < len(self.all("sites")), "controls": [{"code": code, "name": named(code)} for code in controls],
            "balances": [{"account": account, "name": named(account), **({"under": mains[account]} if (mains.get(account), currency) in sums else {}), "currency": currency, **figures(line, lambda value: divide(value, divisor)), "ledger": figures(kept, lambda value: divide(value, divisor)),
                          **({"converted": figures(line, lambda value: divide(value * UNIT, rate * divisor))} if exchange else {})} for (account, currency), (line, kept) in sorted(sums.items(), key=lambda one: one[0])]}


JOURNALS = ("SAL", "PUR", "BNK", "GEN")


def journal_of(kind):
    """The journal an entry is in, by the document that made it. What was entered by hand is in the general one."""
    one = KINDS.get(kind)
    if not one:
        return "GEN"
    return "BNK" if one["role"] in ("pay", "spend") else {"sale": "SAL", "purchase": "PUR"}.get(one["side"], "GEN")


# What the entries can be narrowed to, beside the criteria: a field of the journal or of its lines, compared with a value
RULES = {"number": "text", "date": "date", "site": "text", "journal": "text", "type": "text", "source": "text", "reference": "text", "description": "text", "currency": "text", "account": "text", "party": "text", "amount": "amount", "line": "count"}
SAME = {"Equal": lambda a, b: a == b, "Greater than": lambda a, b: a > b, "Less than": lambda a, b: a < b, "Different": lambda a, b: a != b}
LONGEST = 1000


def rules_of(given):
    if given is None:
        return []
    if not isinstance(given, list) or len(given) > 20:
        raise Refused("There can be 20 conditions at most")
    found = []
    for one in given:
        one = one if isinstance(one, dict) else {}
        field, operator = one.get("field"), one.get("operator")
        if not isinstance(field, str) or field not in RULES:
            raise Refused("Choose a field for each condition")
        if not isinstance(operator, str) or operator not in SAME:
            raise Refused("Choose an operator for each condition")
        kind, typed = RULES[field], words(one.get("value"), "Value", 60)
        wanted = date_of(typed, "Value", True) if kind == "date" else money(typed, "Value") if kind == "amount" else count(typed, "Value", 0, 999999999) if kind == "count" else typed.upper()
        found.append((field, kind, SAME[operator], wanted))
    return found


def parties(self, r):
    """Everyone this person may choose from: the customers and the suppliers they may see, and who has entries in their branches."""
    may = {name: self.can(f"{name}.view") for name in ("customers", "suppliers", "entries")}
    may["entries"] = may["entries"] or self.can("credit.view")
    if not any(may.values()):
        self.need("customers.view")
    sites, found = self.scope({}), {}
    if may["entries"]:
        for row in self.rows(f"SELECT DISTINCT customer AS code FROM entries WHERE customer <> '' AND site IN ({marks(sites)}) ORDER BY customer", *sites):
            found[row["code"]] = ((self.record("customers", row["code"]) or self.record("suppliers", row["code"])) or {}).get("name") or ""
    for table in ("customers", "suppliers"):
        if may[table]:
            for row in self.all(table):
                found.setdefault(row["code"], row["name"])
    return {"parties": [{"code": code, "name": found[code]} for code in sorted(found)]}


def account_lines(self, r):
    """The entries of an account, the oldest first, with the balance after each, and its balances by month for whole fiscal years."""
    self.need("entries.view")
    sites, (start, end) = self.scope(r), period(r)
    if start > end:
        raise Refused("The end date is before the start date")
    account, control, party = words(r.get("account"), "Account", 20).upper(), words(r.get("control"), "Control", 20).upper(), words(r.get("party"), "Customer or supplier", 20).upper()
    currency, source, reference = words(r.get("currency"), "Selection currency", 3).upper(), words(r.get("source"), "Source document", 40).upper(), words(r.get("reference"), "Reference", 60).upper()
    journal, type_ = words(r.get("journal"), "Journal", 3), words(r.get("type"), "Type", 20)
    if journal and journal not in JOURNALS:
        raise Refused("This journal does not exist")
    if type_ and type_ != "entry" and type_ not in KINDS:
        raise Refused("This type does not exist")
    mine = self.company["currency"]
    rate = saved(self.rate_for(currency, min(end, today()))) if currency and currency != mine else UNIT
    turn = lambda value: text(divide(value * UNIT, rate))
    asked = count(r.get("page") or "1", "Page", 1, 999999999)

    def named(code):
        return {"code": code, "name": (self.record("accounts", code) or {}).get("name", "")}

    mains, family = self.mains(), {*self.family(account)}
    if r.get("choices") is True:  # To choose from, before anything is asked for
        every = self.rows(f"SELECT account,max(customer) AS party FROM entries WHERE site IN ({marks(sites)}) GROUP BY account ORDER BY account", *sites)
        return {"accounts": [named(code) for code in sorted({row["account"] for row in every} | {mains[row["account"]] for row in every if row["account"] in mains})], "controls": [named(row["account"]) for row in every if row["party"]]}
    # What is shown is in the currency of the ledger, each entry at the rate of its day; the selection currency goes from the company's own amounts
    ledger, turned = self.ledger(r.get("ledger"))
    rules = rules_of(r.get("rules"))
    at = lambda day: int(day[:4]) * 12 + int(day[5:7]) - 1
    by_amount = any(rule[0] == "amount" for rule in rules)
    empty = lambda: {"debit": 0, "credit": 0, "plus": 0, "minus": 0}
    opening = own_opening = debit = credit = own_debit = own_credit = 0
    debits = set()
    earliest = latest = ""
    lines, accounts, controls, months = [], set(), set(), {}
    for row in self.rows(f"SELECT entries.id,entries.number,line,entries.date,account,entries.customer AS party,debit,credit,currency,description,source,entries.site,documents.kind,json_extract(documents.payload,'$.reference') AS reference FROM entries LEFT JOIN documents ON documents.number = entries.source WHERE entries.site IN ({marks(sites)}) ORDER BY entries.date,entries.id", *sites):
        accounts.add(row["account"])
        if row["account"] in mains:
            accounts.add(mains[row["account"]])
        if row["party"]:
            controls.add(row["account"])
        kind = row["kind"] or ""
        ref = (row["reference"] or "") if kind and self.can(f"{KINDS[kind]['key']}.view") else ""
        if (account and row["account"] not in family or control and (row["account"] != control or not row["party"]) or party and row["party"] != party or source and row["source"] != source
                or reference and reference not in ref.upper() or journal and journal_of(kind) != journal or type_ and (kind or "entry") != type_):
            continue
        own_plus, own_minus = saved(row["debit"]), saved(row["credit"])
        if rules:
            held = {**dict(row), "reference": ref, "journal": journal_of(kind), "type": kind or "entry", "amount": turned(own_plus or own_minus, row["date"], row["number"]) if by_amount else 0}
            if not all(same(held[field].upper() if sort == "text" else held[field], wanted) for field, sort, same, wanted in rules):
                continue
        earliest, latest = earliest or row["date"], row["date"]
        if row["date"] > end:
            continue
        plus, minus = turned(own_plus, row["date"], row["number"]), turned(own_minus, row["date"], row["number"])
        if row["date"] < start:
            opening += plus - minus
            own_opening += own_plus - own_minus
            continue
        month = months.setdefault(at(row["date"]), empty())
        for name, value in (("debit", plus), ("credit", minus), ("plus", own_plus), ("minus", own_minus)):
            month[name] += value
        debit += plus
        credit += minus
        own_debit += own_plus
        own_credit += own_minus
        if own_plus:
            debits.add(row["id"])
        balance = opening + debit - credit
        lines.append({**{key: row[key] for key in ("id", "number", "line", "date", "account", "party")}, "debit": text(plus), "credit": text(minus), **{key: row[key] for key in ("currency", "description", "source", "site")},
                      "kind": kind, "reference": ref, "journal": journal_of(kind), "balance": text(balance)})
    pages = max(1, -(-len(lines) // LONGEST))
    page = min(asked, pages)
    shown, sides = lines[(page - 1) * LONGEST:page * LONGEST], {}
    numbers = list(dict.fromkeys(line["number"] for line in shown))
    # The accounts on the other side of the same journal
    for row in self.rows(f"SELECT number,account,debit FROM entries WHERE number IN ({marks(numbers)}) ORDER BY id", *numbers):
        sides.setdefault(row["number"], []).append(row)
    matches = self.matches()
    for line in shown:
        line.update(matches.get(line["id"], {"match": "", "matched": ""}))
        line["offset"] = list(dict.fromkeys(row["account"] for row in sides.get(line["number"], []) if (not row["debit"]) == (line["id"] in debits)))

    # The months of the dates asked for and nothing outside them, also without movement, from the first entry on
    given, top = bool(r.get("to")), max(latest, today())
    low = max(start, earliest) or (end if given else today())
    low = end if given and low > end else low
    high = end if given else max(top, low)
    held, own_held, periods = opening, own_opening, []
    for key in range(at(low), min(at(high), max(at(low), at(top))) + 1):
        month = months.get(key) or empty()
        held += month["debit"] - month["credit"]
        own_held += month["plus"] - month["minus"]
        periods.append({"date": min(end, f"{key // 12:04d}-{key % 12 + 1:02d}-{monthrange(key // 12, key % 12 + 1)[1]:02d}"), "ledger": {"balance": text(held), "debit": text(month["debit"]), "credit": text(month["credit"])},
                        "selected": {"balance": turn(own_held), "debit": turn(month["plus"]), "credit": turn(month["minus"])}})
    who = (self.record("customers", party) or self.record("suppliers", party) or {}) if party else {}
    return {"currency": ledger, "selection": currency or mine, "limited": len(self.mine()) < len(self.all("sites")), "accounts": [named(code) for code in sorted(accounts)], "controls": [named(code) for code in sorted(controls)], "partyName": who.get("name", ""),
            "total": len(lines), "page": page, "pages": pages, "first": (page - 1) * LONGEST, "lines": shown, "opening": text(opening), "closing": text(opening + debit - credit),
            "ledger": {"debit": text(debit), "credit": text(credit), "balance": text(debit - credit)}, "selected": {"debit": turn(own_debit), "credit": turn(own_credit), "balance": turn(own_debit - own_credit)},
            "periods": periods}


def home(self, r):
    """The figures of the home page, each only for those who may see what it comes from."""
    sites, now = self.scope(r), today()
    month = now[:8] + "01"
    end = (date.fromisoformat(month) - timedelta(days=1)).isoformat()
    same = end[:8] + min(now[8:], end[8:])
    found = {"date": now, "now": pending(self, sites), "days": self.company["expiryDays"], "todo": []}
    net = lambda start, end: text(self.row(f"SELECT coalesce(sum(net), 0) AS n FROM sales WHERE date BETWEEN ? AND ? AND site IN ({marks(sites)})", start, end, *sites)["n"])
    if self.can("invoices.view"):
        days = self.rows(f"SELECT date,sum(net) AS net FROM sales WHERE date BETWEEN ? AND ? AND site IN ({marks(sites)}) GROUP BY date ORDER BY date", away(-29), now, *sites)
        found["sales"] = {"today": net(now, now), "month": net(month, now), "before": net(end[:8] + "01", same),
                          "count": self.row(f"SELECT count(*) AS n FROM documents WHERE kind = 'invoice' AND date = ? AND site IN ({marks(sites)})", now, *sites)["n"],
                          "days": [{"date": row["date"], "net": text(row["net"])} for row in days],
                          "products": best(self, "product", "products", 5, month, now, sites), "customers": best(self, "customer", "customers", 5, month, now, sites)}
    if self.can("credit.view"):
        for name, by in (("receivable", "customer"), ("payable", "supplier")):
            parties = aged(self, {**r, "by": by, "date": ""})["parties"]
            found[name] = {"total": text(sum(saved(row["total"]) for row in parties)), "overdue": text(sum(saved(row[part]) for row in parties for part in ("d30", "d60", "d90", "over")))}
    if self.can("entries.view"):
        found["money"] = {"bank": text(balance_of(self, self.company["bankAccount"], sites)), "pos": text(balance_of(self, self.company["posAccount"], sites)) if self.company["posAccount"] else "", "cash": text(balance_of(self, self.company["cashAccount"], sites)) if self.company["cashAccount"] else ""}
    for permission, kind, test in WAITING:
        if self.can(permission):
            n = self.row(f"SELECT count(*) AS n FROM documents WHERE kind = ? AND {test} AND site IN ({marks(sites)})", kind, *sites)["n"]
            if n:
                found["todo"].append({"does": permission, "count": n})
    if self.can("currencies.view") or self.can("orders.create") or self.can("quotes.create"):
        found["rates"] = True
    return found


def chain_figures(self, everyone, sites, now, owing):
    """What each shop of a chain owes and bought, and all of them together."""
    year, codes, total, shops, sold = now[:4] + "-01-01", [one["code"] for one in everyone], {}, [], None
    net = lambda start, end: {row["customer"]: row["n"] for row in self.rows(f"SELECT customer,sum(net) AS n FROM sales WHERE customer IN ({marks(codes)}) AND date BETWEEN ? AND ? AND site IN ({marks(sites)}) GROUP BY customer", *codes, start, end, *sites)}
    if self.can("invoices.view"):
        sold = net(year, now), net(year_before(year), year_before(now))
    due = {row["party"]: row for row in owing or []}
    for one in everyone:
        row, figures = due.get(one["code"]) or {}, {}
        if owing is not None:
            figures |= {"owed": saved(row.get("total", "0")), "overdue": sum(saved(row.get(key, "0")) for key in ("d30", "d60", "d90", "over"))}
        if sold:
            figures |= {"year": sold[0].get(one["code"], 0), "before": sold[1].get(one["code"], 0)}
        for key, value in figures.items():
            total[key] = total.get(key, 0) + value
        shops.append({"code": one["code"], "name": one["name"], "area": one.get("area") or "", **{key: text(value) for key, value in figures.items()}})
    return {"code": everyone[0]["code"], "name": everyone[0]["name"], "shops": shops, "total": {key: text(value) for key, value in total.items()}}


def hub(self, r):
    """One customer on one page: what is owed, the credit, what they buy, and the last documents of each kind."""
    self.need("customers.view")
    party = words(r.get("party"), "Customer", 20, True).upper()
    customer, sites, now = self.record("customers", party), self.scope(r), today()
    if not customer:
        raise Refused(f"Customer {party} does not exist")
    year = now[:4] + "-01-01"
    found = {"customer": {**customer, "terms": (self.record("terms", customer["terms"]) or {}).get("name") or customer["terms"] if customer.get("terms") else ""}, "last": {}}
    net = lambda start, end: text(self.row(f"SELECT coalesce(sum(net), 0) AS n FROM sales WHERE customer = ? AND date BETWEEN ? AND ? AND site IN ({marks(sites)})", party, start, end, *sites)["n"])
    owing = None
    if self.can("credit.view"):
        got = aged(self, {**r, "by": "customer", "date": ""})
        owing = got["parties"]
        found |= {"credit": credit(self, {"party": party}), "aged": next((row for row in got["parties"] if row["party"] == party), None), "open": [row for row in got["items"] if row["party"] == party]}
    if self.can("invoices.view"):
        found["sales"] = {"year": net(year, now), "before": net(year_before(year), year_before(now)), "products": best(self, "product", "products", 8, year, now, sites, party)}
    everyone = chain_of(self, customer)
    if len(everyone) > 1:
        found["chain"] = chain_figures(self, everyone, sites, now, owing)
    for kind, key in (("quote", "quotes"), ("order", "orders"), ("delivery", "deliveries"), ("return", "returns"), ("invoice", "invoices"), ("credit", "credits"), ("payment", "payments")):
        if self.can(f"{key}.view"):
            rows = self.rows(f"SELECT payload FROM documents WHERE kind = ? AND customer = ? AND site IN ({marks(sites)}) ORDER BY id DESC LIMIT 5", kind, party, *sites)
            found["last"][kind] = [{name: value for name, value in self.named(json.loads(row["payload"])).items() if name != "lines"} for row in rows]
    if "from" in r and self.can("invoices.view"):  # The sales invoices in the dates that are asked for, and what is still open on each
        start, end = date_of(r["from"], "Start date"), date_of(r.get("to"), "End date") or "9999-12-31"
        if start > end:
            raise Refused("The end date is before the start date")
        left = {row["number"]: row["open"] for row in found.get("open", [])}
        rows = self.rows(f"SELECT payload FROM documents WHERE kind = 'invoice' AND customer = ? AND date BETWEEN ? AND ? AND site IN ({marks(sites)}) ORDER BY date DESC, id DESC LIMIT ?", party, start, end, *sites, LISTED)
        found["bills"] = [{**{name: value for name, value in d.items() if name != "lines"}, **({"open": left.get(d["number"]) or text(0)} if "open" in found and d["posted"] else {})} for d in (self.named(json.loads(row["payload"])) for row in rows)]
    return found


def dashboard(self, r):
    """The figures of one area over a period, against as many days before it. Each part only for those who may see what it comes from."""
    area, span, now = str(r.get("area")), str(r.get("span") or "month"), today()
    month = int(now[5:7])
    starts = {"week": away(-6), "month": now[:8] + "01", "quarter": f"{now[:5]}{month - (month - 1) % 3:02d}-01", "year": now[:5] + "01-01"}
    if area not in ("sales", "purchasing", "stock", "accounts"):
        raise Refused("Unknown dashboard")
    if span not in starts:
        raise Refused("Choose a period")
    sites, start, shift = self.scope(r), starts[span], lambda day, by: (date.fromisoformat(day) + timedelta(days=by)).isoformat()
    days = (date.fromisoformat(now) - date.fromisoformat(start)).days + 1
    first, end, found = shift(start, -days), shift(start, -1), {"from": start, "to": now, "days": days}
    many = lambda kind, test, *values: self.row(f"SELECT count(*) AS n FROM documents WHERE kind = ? AND {test} AND site IN ({marks(sites)})", kind, *values, *sites)["n"]
    undone, checked, billed, later = WAITING[0][2], WAITING[1][2], WAITING[2][2], "json_extract(payload,'$.posted') = 0"
    move = f"(({checked}) OR ({billed}))"
    steps = lambda *all_: [{"kind": kind, "count": many(kind, "date BETWEEN ? AND ?", start, now), "waiting": many(kind, test) if test else None} for kind, key, test in all_ if self.can(f"{key}.view")]
    posted = f"json_extract(payload,'$.posted') = 1 AND date BETWEEN ? AND ? AND site IN ({marks(sites)}) ORDER BY id"

    def waits(kind):
        rows = [self.named(json.loads(row["payload"])) for row in self.rows(f"SELECT payload FROM documents WHERE kind = ? AND {undone} AND site IN ({marks(sites)}) ORDER BY date,id LIMIT 6", kind, *sites)]
        return [{"kind": kind, "number": d["number"], "partyName": d.get("partyName") or "", "date": d["date"]} for d in rows]

    def biggest(sums, table, most=5):
        return [{"code": code, "name": (self.record(table, code) or {}).get("name", ""), "net": text(net)} for code, net in sorted((one for one in sums.items() if one[1] > 0), key=lambda one: (-one[1], one[0]))[:most]]

    if area == "sales":
        if self.can("invoices.view"):
            net = lambda a, b: text(self.row(f"SELECT coalesce(sum(net), 0) AS n FROM sales WHERE date BETWEEN ? AND ? AND site IN ({marks(sites)})", a, b, *sites)["n"])
            done = "json_extract(payload,'$.posted') = 1 AND date BETWEEN ? AND ?"
            by_day = self.rows(f"SELECT date,sum(net) AS net FROM sales WHERE date BETWEEN ? AND ? AND site IN ({marks(sites)}) GROUP BY date ORDER BY date", start, now, *sites)
            found["net"] = {"value": net(start, now), "before": net(first, end), "count": many("invoice", done, start, now), "countBefore": many("invoice", done, first, end), "days": [{"date": row["date"], "net": text(row["net"])} for row in by_day]}
            found |= {"products": best(self, "product", "products", 5, start, now, sites), "customers": best(self, "customer", "customers", 5, start, now, sites), "sites": best(self, "site", "sites", 10, start, now, sites)}
        found["steps"] = steps(("quote", "quotes", ""), ("order", "orders", undone), ("delivery", "deliveries", move), ("invoice", "invoices", later), ("payment", "payments", later))
        if self.can("orders.view"):
            found["waits"] = waits("order")
    if area == "purchasing":
        if self.can("pinvoices.view"):
            value, before, count_, count_before, by, on = 0, 0, 0, 0, {}, {}
            for row in self.rows(f"SELECT payload FROM documents WHERE kind IN ('pinvoice','pcredit') AND {posted}", first, now, *sites):
                d = json.loads(row["payload"])
                bill = d["kind"] == "pinvoice"
                net = own(saved(d["net"]), d["rate"]) * (1 if bill else -1)
                if d["date"] < start:
                    before, count_before = before + net, count_before + bill
                    continue
                value, count_ = value + net, count_ + bill
                by[d["party"]], on[d["date"]] = by.get(d["party"], 0) + net, on.get(d["date"], 0) + net
            found["spent"] = {"value": text(value), "before": text(before), "count": count_, "countBefore": count_before, "days": [{"date": day, "net": text(net)} for day, net in sorted(on.items())]}
            found["suppliers"] = biggest(by, "suppliers")
        found["steps"] = steps(("request", "requests", ""), ("porder", "porders", undone), ("receipt", "receipts", move), ("pinvoice", "pinvoices", later), ("ppayment", "ppayments", later))
        if self.can("porders.view"):
            found["waits"] = waits("porder")
    if area == "stock" and self.can("stock.view"):
        products, there = goods(self), {key: quantity for key, quantity in held(self, sites).items() if quantity > 0}
        found |= {"now": pending(self, sites), "warn": self.company["expiryDays"], "held": len({code for code, _ in there}), "kept": sum(1 for p in products.values() if p["stock"] and p["active"])}
        if self.can("margins.view"):
            found["worth"] = text(sum(divide(quantity * self.cost(products[code], site), UNIT) for (code, site), quantity in there.items()))
        low = sorted((row for row in stock_list(self, r)["stock"] if row["short"] and row["active"]), key=lambda row: (row["code"], row["site"]))[:6]
        found["low"] = [{key: row[key] for key in ("code", "name", "unit", "site", "quantity", "minimum")} for row in low]
        found["expiry"] = [{key: row[key] for key in ("code", "name", "site", "lot", "expiry", "days")} for row in expiry(self, {"sites": r.get("sites")})["batches"][:6]]
        sold = speed(self, {"sites": r.get("sites"), "from": start, "to": now})["products"]
        brief = lambda row: {key: row[key] for key in ("code", "name", "unit", "sold", "quantity", "last")}
        dormant = [row for row in sold if row["state"] == "Dormant"]
        found |= {"fast": [brief(row) for row in sold if row["state"] == "Fast"][:6], "dormant": [brief(row) for row in dormant[:6]], "dormantCount": len(dormant)}
    if area == "accounts":
        if self.can("credit.view"):
            for name, by, table in (("receivable", "customer", "customers"), ("payable", "supplier", "suppliers")):
                parties = aged(self, {**r, "by": by, "date": ""})["parties"]
                sums = {key: sum(saved(row[key]) for row in parties) for key in ("later", "d30", "d60", "d90", "over", "total")}
                late = {row["party"]: sum(saved(row[key]) for key in ("d30", "d60", "d90", "over")) for row in parties}
                found[name] = {**{key: text(value) for key, value in sums.items()}, "overdue": text(sums["d30"] + sums["d60"] + sums["d90"] + sums["over"]), "late": biggest(late, table)}
        if self.can("entries.view"):
            came, went = {}, {}
            for row in self.rows(f"SELECT payload FROM documents WHERE kind IN ('payment','ppayment','expense') AND {posted}", start, now, *sites):
                d = json.loads(row["payload"])
                flow = flow_of(d)
                came[d["date"]], went[d["date"]] = came.get(d["date"], 0) + max(flow, 0), went.get(d["date"], 0) + max(-flow, 0)
            found["flow"] = {"in": text(sum(came.values())), "out": text(sum(went.values())), "bank": text(balance_of(self, self.company["bankAccount"], sites)), "pos": text(balance_of(self, self.company["posAccount"], sites)) if self.company["posAccount"] else "", "cash": text(balance_of(self, self.company["cashAccount"], sites)) if self.company["cashAccount"] else "",
                             "days": [{"date": day, "in": text(came[day]), "out": text(went[day])} for day in sorted(came)]}
        if self.can("expenses.view"):
            by = {}
            for row in self.rows(f"SELECT payload FROM documents WHERE kind = 'expense' AND date BETWEEN ? AND ? AND site IN ({marks(sites)}) ORDER BY id", start, now, *sites):
                d = json.loads(row["payload"])
                by[d["account"]] = by.get(d["account"], 0) - flow_of(d)
            found["expenses"] = biggest(by, "accounts", 8)
        found["steps"] = steps(("payment", "payments", later), ("ppayment", "ppayments", later), ("expense", "expenses", later), ("register", "registers", WAITING[6][2]))
    return found


def year_before(day):
    return f"{int(day[:4]) - 1}-02-28" if day[5:] == "02-29" else f"{int(day[:4]) - 1}{day[4:]}"


from port.notices import alerts, alerts_seen  # noqa: E402  It uses what is above

LISTS = {"order": ("order",), "delivery": ("delivery",), "return": ("return",), "invoice": ("invoice", "credit"), "porder": ("porder",), "receipt": ("receipt",)}  # The documents each list inquiry goes through


def paper(self, number):
    row = self.row("SELECT payload FROM documents WHERE number = ?", number) if number else None
    return json.loads(row["payload"]) if row else None


def lists(self, r):
    """The documents of a list inquiry, with where each stands and only those that were asked for. What is left out is named by its state, such as Closed."""
    by = r.get("by")
    if not isinstance(by, str) or by not in LISTS:
        raise Refused("Unknown inquiry")
    may = [kind for kind in LISTS[by] if self.can(f"{KINDS[kind]['key']}.view")]
    if not may:
        self.need(f"{KINDS[by]['key']}.view")
    table = "suppliers" if by in ("porder", "receipt") else "customers"
    known, home = self.can(table + ".view"), self.company["currency"]
    owed = {one["number"]: one["open"] for one in aged(self, {"sites": r.get("sites")})["items"]} if by == "invoice" and self.can("credit.view") else None
    (start, end), sites = period(r), self.scope(r)

    def code(name, label, most=20):
        return words(r.get(name), label, most).upper()

    party, least, most, first, last = code("party", "BP"), code("partyFrom", "BP"), code("partyTo", "BP"), code("first", "Number", 30), code("last", "Number", 30)
    product, user, rep = code("product", "Product"), words(r.get("user"), "User", 60).lower(), words(r.get("rep"), "Sales rep", 80).lower()
    without = r.get("without") if "without" in r else []
    if not isinstance(without, list) or len(without) > 20 or any(not isinstance(one, str) for one in without):
        raise Refused("Unknown state")
    found, total, moves = [], 0, {}
    if by in ("order", "porder"):
        for row in self.rows("SELECT payload FROM documents WHERE kind = ?", "delivery" if by == "order" else "receipt"):
            move = json.loads(row["payload"])
            moves.setdefault(move["order"], []).append(move)
    till = f" AND {AT_TILL}" if by == "order" and self.till_only() else ""
    branch = f" OR json_extract(payload,'$.from') IN ({marks(sites)})" if by == "porder" else ""
    for row in self.rows(f"SELECT payload FROM documents WHERE kind IN ({marks(may)}) AND date BETWEEN ? AND ? AND (site IN ({marks(sites)}){branch}){till} ORDER BY {'number' if r.get('sort') == 'Number' else 'date DESC, id DESC'}",
                         *may, start, end, *sites, *(sites if branch else [])):
        d = json.loads(row["payload"])
        if (party and d["party"] != party or least and d["party"] < least or most and d["party"] > most or first and d["number"] < first or last and d["number"] > last
                or product and not any(line["product"] == product for line in d["lines"]) or user and d["createdBy"].lower() != user):
            continue
        bp = (self.record(table, d["party"]) if d["party"] else None) or {}
        if rep and (bp.get("rep") or "").lower() != rep:
            continue
        more, lines = {"rep": bp.get("rep") or "", "address": known and bp.get("address") or "", "phone": known and bp.get("phone") or ""}, d["lines"]
        if by in ("order", "porder"):
            direct, parts, billed = d["category"] == "Direct invoicing", moves.get(d["number"], []), {}
            for move in parts:
                for line in move["lines"] if move["bill"] else []:
                    billed[line["line"]] = billed.get(line["line"], 0) + saved(line["quantity"]) - saved(line["deducted"])
            shown = []
            for at, line in enumerate(lines):
                quantity = saved(line["quantity"])
                gone = (quantity if d["bill"] else 0) if direct else saved(line["delivered"])
                left = 0 if d["closed"] or direct else quantity - gone
                shown.append({**line, "invoiced": text(gone if direct else billed.get(at + 1, 0)), "remaining": text(max(left, 0)), "state": "Closed" if d["closed"] or gone >= quantity else "Pending"})
            lines = shown
            everything, some = all(saved(line["delivered"]) >= saved(line["quantity"]) for line in lines), any(saved(line["delivered"]) > 0 for line in lines)
            charged, part = bool(d["bill"]) if direct else len(parts) > 0 and all(move["bill"] for move in parts), any(move["bill"] for move in parts)
            if by == "order":
                more["moves"] = [move["number"] for move in parts] if self.can("deliveries.view") else []
                more["bills"] = list(dict.fromkeys(bill for bill in (d["bill"], *(move["bill"] for move in parts)) if bill)) if self.can("invoices.view") else []
            more["closing"] = "Closed" if all(line["state"] == "Closed" for line in lines) else "Not closed"
            more["deliveryState"] = "" if direct else "Totally delivered" if everything else "Partially delivered" if some else "Not delivered"
            more["invoiceState"] = "Invoiced" if charged and (direct or everything or d["closed"]) else "Partially invoiced" if part else "Not invoiced"
            states = [d["category"], more["closing"]] if by == "order" else [more["closing"], "Received" if everything else "Not received", "Invoiced" if more["invoiceState"] == "Invoiced" else "Not invoiced"]
        elif by == "delivery":
            back = [line for line in lines if saved(line["returned"]) > 0]
            more["returnState"] = "Not returned" if not back else "Totally returned" if all(saved(line["returned"]) >= saved(line["quantity"]) for line in lines) else "Partially returned"
            states = ["Validated" if d["validated"] else "Not validated", "Invoiced" if d["bill"] else "Not invoiced", "Returned" if back else "Not returned"]
        elif by == "receipt":
            states = ["Invoiced" if d["bill"] else "Not invoiced", "Posted" if d["validated"] else "Not posted"]
        elif by == "invoice":
            more["paidAmount"] = text(saved(d["total"]) - saved(owed.get(d["number"], "0"))) if owed is not None and d["kind"] == "invoice" and d["posted"] and d["currency"] == home else ""
            states = ["Credit memo" if d["kind"] == "credit" else "Invoice", "Posted" if d["posted"] else "Not validated"]
        else:
            order, move = paper(self, d["order"]) if self.can("orders.view") else None, paper(self, d["move"])
            more["currency"], more["terms"] = (order or {}).get("currency") or "", (order or {}).get("terms") or ""
            states, shown = ["Completed" if d["credit"] or d["deducted"] else "Pending"], []
            for line in lines:
                if not order:
                    shown.append(line)
                    continue
                sold = order["lines"][move["lines"][line["line"] - 1]["line"] - 1]
                net, quantity = saved(sold["netPrice"]), saved(line["quantity"])
                gross = net + divide(net * saved(sold["rate"]), 100 * UNIT)
                shown.append({**line, "netPrice": text(net), "grossOfTax": text(gross), "amount": text(divide(net * quantity, UNIT)), "amountWithTax": text(divide(gross * quantity, UNIT)), "tax": sold["tax"]})
            lines = shown
        if any(state in without for state in states):
            continue
        total += 1
        if len(found) < LISTED:
            found.append({**self.named({**d, "lines": lines}), **more})
    return {"total": total, "documents": found}


REPORTS = {"stock.list": stock_list, "stock.expiry": expiry, "stock.speed": speed, "statement": statement, "invoices.daily": daily, "events.list": activity, "alerts": alerts, "alerts.seen": alerts_seen,
           "discounts.list": discounts, "lists": lists, "sales.table": sales_table, "sales.detail": sales_detail,
           "aged": aged, "cash.customer": cash_customer, "reconcile": reconcile, "credit": credit, "cashiers": cashiers, "home": home, "hub": hub, "dashboard": dashboard, "waiting": waiting, "balances.currency": by_currency, "entries.account": account_lines, "parties.list": parties}
