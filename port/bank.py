# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""The bank entries. A bank receipt takes one sum from a customer for several of their orders; a bank payment gives back what credit memos are
worth. Each line is a customer payment of its own order, so balances, ageing and registers count it as always; `bank` ties the lines together.

lib/bank.ts is the same code in TypeScript: change both together (scripts/check-cash.mjs compares them).
"""
from port.store import SIDES, Refused, money, saved, text, words, waits

MOST = 200


def out_of(r):
    if r.get("way") not in ("in", "out"):
        raise Refused("Choose a bank payment or a bank receipt")
    return r["way"] == "out"


def lines_of(self, r, number=None):
    """The lines of one entry, or of all of them, within one's own branches."""
    out = out_of(r)
    found = [one for one in self.near("payment", r) if one.get("bank") and bool(one.get("refund")) == out and (number is None or one["bank"] == number)]
    if number is not None and not found:
        raise Refused("This bank entry does not exist", 404)
    return found if number is None else found[::-1]


def entry(self, lines):
    one = self.named(lines[0])
    return {"number": one["bank"], "date": one["date"], "site": one["site"], "party": one["party"], "partyName": one["partyName"], "method": one["method"], "register": one["register"], "reference": one["reference"], "description": one.get("description") or "",
            "currency": one["currency"], "rate": one["rate"], "refund": bool(one.get("refund")), "amount": text(sum(saved(line["amount"]) for line in lines)), "posted": all(line["posted"] for line in lines), "createdBy": one["createdBy"],
            "postedBy": one.get("postedBy") or "", "bankAccount": one.get("bankAccount") or "", "bankName": one.get("bankName") or "", "entries": [line["entry"] for line in lines if line["entry"]]}


def given(self, credit):
    """What was already given back of a credit memo."""
    return sum(saved(one["amount"]) for one in self.every("payment") if one.get("credit") == credit)


def still_open(self, r):
    """What can still be received or given back: orders that are not paid, or credit memos whose order was paid too much."""
    out, party = out_of(r), r.get("party")

    def mine(d):
        return not party or d["party"] == party

    if not out:
        bills, found = self.every("invoice"), []
        for d in self.near("order", r):
            left = self.balance(d) if mine(d) and self.seen(d) and not waits(d) else 0
            if left > 0:
                own = [one for one in bills if one["order"] == d["number"]]
                found.append({"number": d["number"], "type": "Order", "order": d["number"], "bills": [one["number"] for one in own], "date": d["date"], "due": min([one.get("due") or one["date"] for one in own], default=""), "site": d["site"], "party": d["party"],
                              "currency": d["currency"], "total": d["total"], "left": text(left)})
        return sorted(found, key=lambda one: (one["due"] or "9", one["date"]))
    over, found = {}, []
    for d in self.near("credit", r):
        if not mine(d):
            continue
        if d["order"] not in over:
            over[d["order"]] = -self.balance(self.load(d["order"], "order"))
        left = min(saved(d["total"]) - given(self, d["number"]), over[d["order"]])
        if left > 0:
            over[d["order"]] -= left
            found.append({"number": d["number"], "type": "Credit memo", "order": d["order"], "bills": [d["bill"]], "date": d["date"], "due": "", "site": d["site"], "party": d["party"], "currency": d["currency"], "total": d["total"], "left": text(left)})
    return found


def listed(self, r):
    self.need("payments.view")
    by = {}
    for line in lines_of(self, r):
        by.setdefault(line["bank"], []).append(line)
    return {"entries": [entry(self, lines) for lines in by.values()]}


def get(self, r):
    self.need("payments.view")
    lines, bills = lines_of(self, r, str(r.get("number") or "")), self.every("invoice")
    party = self.record("customers", lines[0]["party"])
    return {"entry": entry(self, lines), "party": {"name": party["name"], "address": party.get("address") or "", "phone": party.get("phone") or "", "email": party.get("email") or ""},
            "lines": [{"number": line["number"], "type": "Credit memo" if line.get("refund") else "Order", "from": line.get("credit") or line["order"], "order": line["order"],
                       "bills": [self.load(line["credit"], "credit")["bill"]] if line.get("credit") else [one["number"] for one in bills if one["order"] == line["order"]], "site": line["site"], "currency": line["currency"], "amount": line["amount"], "entry": line["entry"]} for line in lines]}


def offer(self, r):
    """The customers there is something for, and what each has open."""
    self.need("payments.create")
    self.repay("payment", out_of(r), "create")
    lines = still_open(self, r)
    codes = {line["party"] for line in lines}
    return {"lines": lines, "parties": [{"code": one["code"], "name": one["name"], "phone": one.get("phone") or "", "address": one.get("address") or ""} for one in self.all("customers") if one["code"] in codes], "tills": self.tills(), "banks": self.banking()}


def make(self, r):
    self.need("payments.create")
    out, lines = out_of(r), r.get("lines")
    self.repay("payment", out, "create")
    if not isinstance(lines, list) or not lines or len(lines) > MOST:
        raise Refused("Give at least one line an amount")
    free, seen, wanted = still_open(self, r), set(), []
    for line in lines:
        number = line.get("number") if isinstance(line, dict) else None
        found = next((one for one in free if one["number"] == number), None)
        if not found:
            raise Refused(f"{'Credit memo' if out else 'Order'} {'undefined' if number is None else str(number)[:40]} has nothing open for this customer")
        if number in seen:
            raise Refused(f"{number} is there twice")
        seen.add(number)
        amount = money(line.get("amount"), "Amount")
        if amount <= 0:
            raise Refused("Amount must be above 0")
        if amount > saved(found["left"]):
            raise Refused(f"Only {found['left']} is open on {number}")
        wanted.append((found, amount))
    first = wanted[0][0]
    if any(found[key] != first[key] for found, _ in wanted for key in ("party", "site", "currency")):
        raise Refused("One entry is for one customer, one branch and one currency")
    description = words(r.get("description"), "Description", 200)
    rest = {key: r[key] for key in ("method", "bankAccount", "date", "reference") if key in r}
    made = [self.pay("payment", SIDES["sale"], {"order": found["order"], "refund": out, "amount": text(amount), **rest})["number"] for found, amount in wanted]
    for at, number in enumerate(made):
        line = self.load(number, "payment")
        line |= {"bank": made[0], "description": description, **({"credit": wanted[at][0]["number"]} if out else {})}
        self.change(line)
    return {"number": made[0]}


def post(self, r):
    self.need("payments.post")
    lines = [line for line in lines_of(self, r, str(r.get("number") or "")) if not line["posted"]]
    if not lines:
        raise Refused(f"{r['number']} is already posted")
    for line in lines:
        self.post_document("payment", line["number"])
    return {"number": r["number"]}


def delete(self, r):
    self.need("payments.delete")
    for line in lines_of(self, r, str(r.get("number") or "")):
        self.remove("payment", line["number"])
    return {}


def alone(d):
    """A line is posted and deleted only with its whole entry."""
    if d.get("bank"):
        raise Refused(f"{d['number']} is part of bank {'payment' if d.get('refund') else 'receipt'} {d['bank']}: do it there")


BANK = {"bank.list": listed, "bank.get": get, "bank.open": offer, "bank.make": make, "bank.post": post, "bank.delete": delete}
