# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""Asks what one of each currency is worth today. lib/rates.ts does the same in TypeScript: change both together.

Only the names of the currencies leave, and nothing is saved: the person looks at the rates and saves them.
"""
from concurrent.futures import ThreadPoolExecutor
from decimal import ROUND_HALF_UP, Decimal
import json
import os
import re
import sys
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

WAIT, FROM, FAILED = 8, "Frankfurter", "The rates could not be fetched. Try again later, or type them in."


class Stay(HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None


def place():
    """The checks ask a pretend service on this computer."""
    test = os.environ.get("TOTE_RATES_TEST", "")
    return test if re.fullmatch(r"http://127\.0\.0\.1:[0-9]+/", test) else "https://api.frankfurter.dev/v2/rates"


def ask(own, code):
    """Whether the service answered, and the rate if it knows one."""
    reached = False
    try:
        with build_opener(Stay).open(Request(f"{place()}?base={code}&quotes={own}", headers={"Accept": "application/json", "User-Agent": "Tote"}), timeout=WAIT) as got:
            text = got.read()
        reached = True
        line = next((one for one in json.loads(text) if one.get("base") == code and one.get("quote") == own), {})
        rate = line.get("rate")
        rate = f"{Decimal(rate).quantize(Decimal('0.0001'), ROUND_HALF_UP):f}" if type(rate) in (int, float) and 0 < rate < 1e9 else "0"
        if float(rate) > 0 and re.fullmatch("[0-9]{4}-[0-9]{2}-[0-9]{2}", str(line.get("date"))):
            return True, {"code": code, "rate": rate, "date": line["date"]}
    except HTTPError as problem:  # A currency that it does not know is refused
        return 400 <= problem.code < 500 and problem.code != 429, None
    except (OSError, ValueError, AttributeError, TypeError) as problem:
        print(f"Rate of {code} not fetched: {problem}", file=sys.stderr)
    return reached, None


def worth(wanted):
    own, codes = wanted["own"], wanted["codes"]
    with ThreadPoolExecutor(8) as pool:
        found = list(pool.map(lambda code: ask(own, code), codes))
    if not any(reached for reached, _ in found):
        return 503, {"error": FAILED}
    return 200, {"from": FROM, "rates": [one for _, one in found if one], "missing": [code for code, (_, one) in zip(codes, found) if not one]}
