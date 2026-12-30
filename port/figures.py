# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""Sales by anything, over any days, next to any others: what the home page, the customer map, the board, the overview and the
weekly brief are drawn from. And where each customer is.

lib/figures.ts is the same code in TypeScript: change both together (scripts/check-figures.mjs compares them).
"""
import json
import re

from port.reports import DIMENSIONS, goods
from port.store import Refused, date_of, dump, marks, text, today, words

ASKED, STRETCHES, MANY = 40, 62, 5000  # Questions at once; stretches a period is cut in; customers in one list
SPOT = re.compile(r"-?[0-9]{1,3}(\.[0-9]+)?")
SEES = ("invoices.view", "ceo.view", "margins.view")


def sees(self):
    return any(self.can(one) for one in SEES)


def degree(value, name, most):
    """A degree as kept: six decimals at most, about ten centimetres."""
    typed = words(value, name, 24)
    if not typed:
        return ""
    if not SPOT.fullmatch(typed) or abs(float(typed)) > most:
        raise Refused(f"{name} must be a number from -{most} to {most}")
    whole, _, part = typed.partition(".")
    kept = part[:6].rstrip("0")
    return str(int(whole)) + (f".{kept}" if kept else "") if int(whole) or not typed.startswith("-") else "0" if not kept else f"-0.{kept}"


def whereabouts(given, before):
    """Where a customer is and who looks after it. What is not given stays as it was."""
    def of(name):
        return given[name] if name in given else (before or {}).get(name, "")

    lat, lng = degree(of("lat"), "Latitude", 90), degree(of("lng"), "Longitude", 180)
    if bool(lat) != bool(lng):
        raise Refused("Give both the latitude and the longitude")
    return {"area": words(of("area"), "Area", 60), "rep": words(of("rep"), "Sales rep", 60), "lat": lat, "lng": lng}


def empty():
    return {"net": 0, "quantity": 0, "bills": set(), "customers": set()}


def shown(total):
    return {"net": text(total["net"]), "quantity": text(total["quantity"]), "invoices": len(total["bills"]), "customers": len(total["customers"])}


def span(one):
    one = one if isinstance(one, dict) else {}
    start, end = date_of(one.get("from"), "Start date", True), date_of(one.get("to"), "End date", True)
    if start > end:
        raise Refused("The start date is after the end date")
    return start, end


def cut(given):
    if given is None:
        return []
    if not isinstance(given, list) or len(given) > STRETCHES:
        raise Refused("Too many stretches")
    return [span(one) for one in given]


def figures(self, r):
    """The answers to several questions at once: {from,to,cfrom,cto,by,filters,course,past,top}."""
    if not sees(self):
        self.need("invoices.view")
    asked = r.get("queries")
    if not isinstance(asked, list) or not asked or len(asked) > ASKED:
        raise Refused("Ask for 1 to 40 figures at a time")
    sites, products, places, people, read = self.scope(r), goods(self), {site["code"]: site for site in self.all("sites")}, {one["code"]: one for one in self.all("customers")}, {}

    def sold(period):
        if period not in read:
            read[period] = self.rows(f"SELECT date,number,kind,site,product,customer,sum(net) AS net,sum(quantity) AS quantity FROM sales WHERE date BETWEEN ? AND ? AND site IN ({marks(sites)}) GROUP BY number,product", *period, *sites)
        return read[period]

    def answer(one):
        if not isinstance(one, dict):
            raise Refused("Unknown question")
        by, filters, top = one.get("by") or "", {} if one.get("filters") is None else one["filters"], one.get("top", MANY)
        if by and by not in DIMENSIONS or not isinstance(filters, dict) or not isinstance(top, int) or isinstance(top, bool) or not 1 <= top <= MANY:
            raise Refused("Unknown question")
        for key, wanted in filters.items():
            if key not in DIMENSIONS or not isinstance(wanted, list) or len(wanted) > 2000 or any(not isinstance(value, str) for value in wanted):
                raise Refused("Unknown filter")
        course, past = cut(one.get("course")), cut(one.get("past"))

        def fresh(key, name):
            return {"key": key, "name": name, "now": empty(), "then": empty(), "course": [empty() for _ in course], "past": [empty() for _ in past]}

        total, found = fresh("", "Total"), {}

        def collect(period, when, cuts, into):
            for row in sold(period):
                p, site, who = products[row["product"]], places[row["site"]], people.get(row["customer"]) or {}
                values = {"region": site["region"], "site": site["code"], "group": p["group"], "category": p["category"], "brand": p["brand"], "subBrand": p["subBrand"], "item": p["code"], "customer": row["customer"], "area": who.get("area") or "", "rep": who.get("rep") or ""}
                if any(wanted and values[key] not in wanted for key, wanted in filters.items()):
                    continue
                lines = [total]
                if by:
                    key = values[by]
                    if key not in found:
                        found[key] = fresh(key, {"customer": who.get("name") or key, "site": site["name"], "category": p["categoryName"], "brand": p["brandName"], "item": p["name"]}.get(by, key))
                    lines.append(found[key])
                at = next((at for at, (start, end) in enumerate(cuts) if start <= row["date"] <= end), -1)
                for line in lines:
                    for sums in ([line[when]] if at < 0 else [line[when], line[into][at]]):
                        sums["net"] += row["net"]
                        sums["quantity"] += row["quantity"]
                        if row["kind"] == "invoice":
                            sums["bills"].add(row["number"])
                        if row["net"] > 0:
                            sums["customers"].add(row["customer"])

        collect(span(one), "now", course, "course")
        if one.get("cfrom"):
            collect(span({"from": one["cfrom"], "to": one.get("cto")}), "then", past, "past")

        def say(line):
            return {"key": line["key"], "name": line["name"], "now": shown(line["now"]), "then": shown(line["then"]),
                    **({"course": [shown(part) for part in line["course"]]} if course else {}), **({"past": [shown(part) for part in line["past"]]} if past else {})}

        rows = sorted(found.values(), key=lambda line: (-line["now"]["net"], -line["then"]["net"], line["key"]))
        return {"total": say(total), "count": len(rows), "rows": [say(line) for line in rows[:top]]}

    return {"today": today(), "results": [answer(one) for one in asked]}


def customer_map(self, r):
    """Every customer with its place, the branch it buys most from, and when it first and last bought."""
    if not self.can("ceo.view"):
        self.need("customers.view")
    sites, found, may = self.scope(r), {}, sees(self)
    for row in self.rows(f"SELECT customer,site,sum(net) AS net,min(CASE WHEN kind = 'invoice' THEN date END) AS first,max(CASE WHEN kind = 'invoice' THEN date END) AS last FROM sales WHERE site IN ({marks(sites)}) GROUP BY customer,site ORDER BY customer,site", *sites):
        one = found.setdefault(row["customer"], {"site": "", "net": None, "first": "", "last": ""})
        if one["net"] is None or row["net"] > one["net"]:
            one["net"], one["site"] = row["net"], row["site"]
        if row["first"] and (not one["first"] or row["first"] < one["first"]):
            one["first"] = row["first"]
        if row["last"] and row["last"] > one["last"]:
            one["last"] = row["last"]
    none = {"site": "", "first": "", "last": ""}
    return {"customers": [{"code": one["code"], "name": one["name"], "active": one["active"], **{key: one.get(key) or "" for key in ("area", "rep", "lat", "lng")}, "site": found.get(one["code"], none)["site"],
                           **({key: found.get(one["code"], none)[key] for key in ("first", "last")} if may else {})} for one in self.all("customers")]}


def customer_places(self, r):
    """A list of places for customers there already are. All of it is kept, or nothing."""
    self.need("customers.modify")
    rows, seen = r.get("rows"), set()
    if not isinstance(rows, list) or not rows or len(rows) > MANY:
        raise Refused("The list must have 1 to 5000 customers")
    for at, row in enumerate(rows):
        line = f"Line {at + 1}: "
        if not isinstance(row, dict):
            raise Refused(line + "nothing is given")
        code = words(row.get("code"), "Customer", 20).upper()
        held = self.record("customers", code) if code else None
        if not held:
            raise Refused(f"{line}customer {code} does not exist")
        if code in seen:
            raise Refused(f"{line}customer {code} is there twice")
        seen.add(code)
        try:
            kept = whereabouts(row, held)
        except Refused as problem:
            raise Refused(line + str(problem)) from None
        self.db.execute("UPDATE customers SET payload = ? WHERE code = ?", (dump({**held, **kept}), code))
    return {"changed": len(rows)}


FIGURES = {"figures": figures, "customers.map": customer_map, "customers.places": customer_places}
