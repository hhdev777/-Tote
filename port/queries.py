# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""Queries on the accounts and their follow-up: what was asked about an account, a document or a customer, who has to answer and until when,
what they said, and how often they were reminded.

lib/queries.ts is the same code in TypeScript: change both together (scripts/check-flow.mjs compares them).
"""
from datetime import date
import json
import re

from port.store import ADMIN, LISTED, Refused, date_of, person, today, words

TABLE = "queries (id INTEGER PRIMARY KEY, site TEXT NOT NULL, payload TEXT NOT NULL)"
LONG = 500


def may(self, q):
    """Who reads the journals may ask, and sees every query of the branches; everyone else sees what they were asked or asked themselves."""
    return self.user["username"] in (q["to"], q["by"]) or self.can("entries.view") and q["site"] in self.mine()


def ends(self, q):
    return q["by"] == self.user["username"] or self.can("entries.create") and q["site"] in self.mine()


def days_from(day):
    return (date.fromisoformat(today()) - date.fromisoformat(day)).days


def users(self):
    return [person(row) for row in self.rows("SELECT * FROM users ORDER BY name,id")]


def works(one, site):
    return one["active"] and (one["role"] == ADMIN or bool(one["permissions"]) and site in one["sites"])


def shown(self, q, names):
    waits = q["state"] == "Waiting"
    account = self.record("accounts", q["account"]) if q["account"] else None
    party = (self.record("customers", q["party"]) or self.record("suppliers", q["party"])) if q["party"] else None
    document = self.row("SELECT kind FROM documents WHERE number = ?", q["number"]) if q["number"] else None
    return {**q, "kind": document["kind"] if document else "entry" if q["number"] else "", "toName": names.get(q["to"]) or q["to"], "byName": names.get(q["by"]) or q["by"], "accountName": account["name"] if account else "", "partyName": party["name"] if party else "",
            "said": [{**one, "name": names.get(one["user"]) or one["user"]} for one in q["said"]], "days": days_from(q["waiting"]) if waits else 0, "overdue": waits and q["due"] < today(),
            "mine": q["to"] == self.user["username"], "ends": ends(self, q)}


def held(self, key):
    row = self.row("SELECT payload FROM queries WHERE id = ?", int(key)) if re.fullmatch(r"[1-9][0-9]{0,11}", str(key)) else None
    q = json.loads(row["payload"]) if row else None
    if not q or not may(self, q):
        raise Refused("This query does not exist", 404)
    return q


def put(self, q):
    self.db.execute("UPDATE queries SET payload = ? WHERE id = ?", (json.dumps(q, ensure_ascii=False), q["id"]))


def tell(self, type, q, to):
    self.log(type, {"site": q["site"], "kind": "query", "number": str(q["id"]), "party": q["party"]}, to)


def reply(self, q):
    return {"query": shown(self, q, {one["username"]: one["name"] for one in users(self)})}


def listed(self, r):
    everyone, sites = users(self), self.mine()
    names = {one["username"]: one["name"] for one in everyone}
    found = [q for q in (json.loads(row["payload"]) for row in self.rows("SELECT payload FROM queries ORDER BY id DESC")) if may(self, q)]
    people = [{"username": one["username"], "name": one["name"], "role": "Developer" if self.owner(one["id"]) else one["role"], "sites": [site for site in sites if works(one, site)]} for one in everyone if one["active"] and one["id"] != self.user["id"]] if self.can("entries.view") else []
    return {"total": len(found), "queries": [shown(self, q, names) for q in found[:LISTED]], "people": [one for one in people if one["sites"]]}


def ask(self, r):
    self.need("entries.view")
    site, account, number = self.place(r), words(r.get("account"), "Account", 20).upper(), words(r.get("number"), "Document", 40).upper()
    question, due = words(r.get("question"), "Question", LONG, True), date_of(r.get("due"), "Answer by", True)
    to = next((one for one in users(self) if one["username"] == r.get("to")), None)
    party = words(r.get("party"), "Customer or supplier", 20).upper()
    if not account and not number and not party:
        raise Refused("Choose the account, the document or the customer it is about")
    if account and not self.record("accounts", account):
        raise Refused(f"Account {account} does not exist")
    if number:
        document, entry = self.row("SELECT site,customer FROM documents WHERE number = ?", number), self.row("SELECT site FROM entries WHERE number = ?", number)
        found = document or entry
        if not found or found["site"] != site:
            raise Refused(f"Document {number} does not exist at {site}")
        party = party or (document["customer"] if document else "")
    if party and not self.record("customers", party) and not self.record("suppliers", party):
        if r.get("party"):
            raise Refused(f"Customer or supplier {party} does not exist")
        party = ""
    if not to or not works(to, site):
        raise Refused(f"Choose someone who works at {site}")
    if to["id"] == self.user["id"]:
        raise Refused("Choose someone else to answer")
    if due < today():
        raise Refused("Answer by is before today")
    q = {"site": site, "account": account, "number": number, "party": party, "question": question, "to": to["username"], "by": self.user["username"], "date": today(), "waiting": today(), "due": due, "state": "Waiting", "said": [],
         "reminders": 0, "reminded": "", "closedBy": "", "closedOn": ""}
    self.db.execute("INSERT INTO queries (site,payload) VALUES (?,?)", (site, "{}"))
    q["id"] = self.row("SELECT max(id) AS n FROM queries")["n"]
    put(self, q)
    tell(self, "Query asked", q, q["to"])
    return reply(self, q)


def say(self, r):
    """The one who was asked answers; anyone else who writes asks again."""
    q, said, answers = held(self, r.get("id")), words(r.get("text"), "Answer", LONG, True), False
    answers = q["to"] == self.user["username"]
    if q["state"] == "Closed":
        raise Refused("This query is closed")
    q["said"].append({"user": self.user["username"], "date": today(), "text": said})
    if answers:
        q["state"] = "Answered"
    else:
        if q["state"] == "Answered":
            q["waiting"] = today()
        q["state"] = "Waiting"
    put(self, q)
    tell(self, "Query answered" if answers else "Query asked", q, q["by"] if answers else q["to"])
    return reply(self, q)


def remind(self, r):
    q = held(self, r.get("id"))
    if not ends(self, q):
        self.need("entries.view")
    if q["state"] != "Waiting":
        raise Refused("This query does not wait for an answer")
    if q["to"] == self.user["username"]:
        raise Refused("You are the one to answer")
    q |= {"reminders": q["reminders"] + 1, "reminded": today()}
    put(self, q)
    tell(self, "Query reminder", q, q["to"])
    return reply(self, q)


def close(self, r):
    q = held(self, r.get("id"))
    if not ends(self, q):
        self.need("entries.create")
    if q["state"] == "Closed":
        raise Refused("This query is closed")
    q |= {"state": "Closed", "closedBy": self.user["username"], "closedOn": today()}
    put(self, q)
    return reply(self, q)


def reopen(self, r):
    q = held(self, r.get("id"))
    if not ends(self, q):
        self.need("entries.create")
    if q["state"] != "Closed":
        raise Refused("This query is not closed")
    answered = bool(q["said"]) and q["said"][-1]["user"] == q["to"]
    q |= {"state": "Answered" if answered else "Waiting", "waiting": q["waiting"] if answered else today(), "closedBy": "", "closedOn": ""}
    put(self, q)
    return reply(self, q)


QUERIES = {"queries.list": listed, "queries.ask": ask, "queries.say": say, "queries.remind": remind, "queries.close": close, "queries.open": reopen}
