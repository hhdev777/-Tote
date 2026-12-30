"""What the figures say: stock, expiry, statements, activity, alerts, margins and the CEO table.

lib/reports.ts is the same code in TypeScript: change both together (scripts/check-flow.mjs compares them).
"""
from datetime import date, timedelta
import json

from port.store import LISTED, UNIT, Refused, count, date_of, divide, marks, own, saved, text, today, words

DIMENSIONS = ("region", "site", "group", "category", "brand", "subBrand", "item", "customer")
NEWEST, FAST = 200, 80  # Lines shown at once; the share of the units sold that makes a product fast-moving


def goods(self):
    """Every product with the names it is grouped by."""
    categories, brands = ({row["code"]: row for row in self.all(table)} for table in ("categories", "brands"))
    return {p["code"]: {"code": p["code"], "name": p["name"], "unit": p["unit"], "boxUnit": p["boxUnit"], "boxSize": p["boxSize"], "active": p["active"], "group": categories[p["category"]]["group"], "category": p["category"],
                        "categoryName": categories[p["category"]]["name"], "brand": p["brand"], "brandName": brands[p["brand"]]["name"] if p["brand"] else "", "subBrand": p["subBrand"], "stock": p["stock"], "minimums": p["minimums"], "purchasePrice": p["purchasePrice"]}
            for p in self.all("products")}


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
        for row in self.rows(f"SELECT payload FROM documents WHERE kind = ? AND site IN ({marks(sites)})", kind, *sites):
            document = json.loads(row["payload"])
            if document["validated"] if kind == "delivery" else document["closed"] or document["category"] != "Normal":
                continue
            for line in document["lines"]:
                key = line["product"], document["site"]
                found[key] = found.get(key, 0) + (saved(line["quantity"]) - (0 if kind == "delivery" else saved(line["delivered"]))) * line["size"]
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


def statement(self, r):
    """What a customer was invoiced and paid, from the posted journals."""
    self.need("statements.view")
    party = words(r.get("party"), "Customer", 20, True).upper()
    customer, (start, end), sites = self.record("customers", party), period(r), self.scope(r)
    if not customer:
        raise Refused(f"Customer {party} does not exist")
    company = self.company
    other = company["supplierAccount"] if company["supplierAccount"] != company["customerAccount"] and self.record("suppliers", party) else ""
    where, values = f"FROM entries WHERE customer = ? AND account <> ? AND site IN ({marks(sites)})", (party, other, *sites)
    opening = sum(saved(row["debit"]) - saved(row["credit"]) for row in self.rows(f"SELECT debit,credit {where} AND date < ?", *values, start))
    balance, lines = opening, []
    for row in self.rows(f"SELECT date,number,site,description,source,debit,credit {where} AND date BETWEEN ? AND ? ORDER BY date,id", *values, start, end):
        balance += saved(row["debit"]) - saved(row["credit"])
        lines.append({**dict(row), "balance": text(balance)})
    waiting = self.row(f"SELECT count(*) AS n FROM documents WHERE customer = ? AND kind IN ('invoice','credit','payment') AND json_extract(payload,'$.posted') = 0 AND date <= ? AND site IN ({marks(sites)})", party, end, *sites)["n"]
    return {"customer": {key: customer[key] for key in ("code", "name", "phone", "email", "address", "taxNumber")}, "opening": text(opening), "lines": lines, "closing": text(balance), "unposted": waiting}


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


def alerts(self, r):
    """The bell: what happened that this person may know about, and what needs doing now."""
    sites, wanted, values = self.mine(), ["type IN ('Discount approved','Discount refused') AND person = ?"], [self.user["username"]]
    if self.can("invoices.view"):
        wanted.append("type = 'Created' AND kind = 'invoice'")
    if self.can("orders.view"):
        wanted.append("type = 'Samples'")
    if self.can("discounts.validate"):
        wanted.append("type = 'Discount asked'")
    where, values = f"FROM events WHERE ({' OR '.join(f'({one})' for one in wanted)}) AND site IN ({marks(sites)})", [*values, *sites]
    seen = self.row("SELECT value FROM prefs WHERE user = ? AND key = 'seen'", self.user["id"])
    now = {"expired": 0, "expiring": 0, "short": 0, "discounts": 0}
    if self.can("stock.view"):
        for row in batches(self, sites, (date.today() + timedelta(days=self.company["expiryDays"])).isoformat()):
            now["expired" if row["expiry"] < today() else "expiring"] += 1
        there = held(self, sites)
        now["short"] = sum(there.get((p["code"], site), 0) < saved(least) for p in self.all("products") if p["active"] for site, least in p["minimums"].items() if site in sites)
    if self.can("discounts.validate"):
        now["discounts"] = self.row(f"SELECT count(*) AS n FROM documents WHERE kind = 'invoice' AND json_extract(payload,'$.askedDiscount.state') = 'Waiting' AND site IN ({marks(sites)})", *sites)["n"]
    return {"events": [told(self, row) for row in self.rows(f"SELECT * {where} ORDER BY id DESC LIMIT 50", *values)], "now": now, "days": self.company["expiryDays"],
            "unread": self.row(f"SELECT count(*) AS n {where} AND id > ?", *values, json.loads(seen["value"]) if seen else 0)["n"]}


def alerts_seen(self, r):
    self.keep_pref("seen", str(count(str(r.get("id")), "Alert", 0, 999999999)))
    return {}


def discounts(self, r):
    self.need("discounts.view")
    sites, (start, end) = self.scope(r), period(r)
    rows = self.rows(f"SELECT payload FROM documents WHERE kind = 'invoice' AND json_extract(payload,'$.askedDiscount.state') IS NOT NULL AND date BETWEEN ? AND ? AND site IN ({marks(sites)}) ORDER BY id DESC LIMIT ?", start, end, *sites, LISTED)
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
    picked, products, places = chosen(r), goods(self), {site["code"]: site for site in self.all("sites")}

    def values_of(row):
        p, site = products[row["product"]], places[row["site"]]
        return {"region": site["region"], "site": site["code"], "group": p["group"], "category": p["category"], "brand": p["brand"], "subBrand": p["subBrand"], "item": p["code"], "customer": row["customer"]}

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


def year_before(day):
    return f"{int(day[:4]) - 1}-02-28" if day[5:] == "02-29" else f"{int(day[:4]) - 1}{day[4:]}"


REPORTS = {"stock.list": stock_list, "stock.expiry": expiry, "stock.speed": speed, "statement": statement, "invoices.daily": daily, "events.list": activity, "alerts": alerts, "alerts.seen": alerts_seen,
           "discounts.list": discounts, "sales.table": sales_table, "sales.detail": sales_detail,
           "aged": aged, "credit": credit}
