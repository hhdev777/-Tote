# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""Signs with ECDSA on the curve P-256 (FIPS 186-5), for the short token that goes with a message to a phone. Python has no such signature of its own."""
from base64 import urlsafe_b64decode, urlsafe_b64encode
import hashlib
import secrets

P = 2 ** 256 - 2 ** 224 + 2 ** 192 + 2 ** 96 - 1
N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551
G = (0x6B17D1F2E12C4247F8BCE6E563A440F277037D812DEB33A0F4A13945D898C296, 0x4FE342E2FE1A7F9B8EE7EB4A7C0F9E162BCE33576B315ECECBB6406837BF51F5)


def add(a, b):
    """Two points of the curve added, with None for the point at infinity."""
    if a is None or b is None:
        return b if a is None else a
    if a[0] == b[0]:
        if (a[1] + b[1]) % P == 0:
            return None
        slope = 3 * (a[0] * a[0] - 1) * pow(2 * a[1], -1, P) % P
    else:
        slope = (b[1] - a[1]) * pow(b[0] - a[0], -1, P) % P
    x = (slope * slope - a[0] - b[0]) % P
    return x, (slope * (a[0] - x) - a[1]) % P


def times(number, point=G):
    found = None
    while number:
        if number & 1:
            found = add(found, point)
        point, number = add(point, point), number >> 1
    return found


def text(number):
    return urlsafe_b64encode(number.to_bytes(32, "big")).rstrip(b"=").decode()


def plain(value):
    return urlsafe_b64decode(value + "=" * (-len(value) % 4))


def new_key():
    secret = secrets.randbelow(N - 1) + 1
    x, y = times(secret)
    return {"d": text(secret), "x": text(x), "y": text(y)}


def sign(key, message):
    """The two numbers of the signature, one after the other (RFC 7518, ES256)."""
    secret, digest = int.from_bytes(plain(key["d"]), "big"), int.from_bytes(hashlib.sha256(message).digest(), "big")
    while True:
        once = secrets.randbelow(N - 1) + 1
        r = times(once)[0] % N
        s = pow(once, -1, N) * (digest + r * secret) % N
        if r and s:
            return r.to_bytes(32, "big") + s.to_bytes(32, "big")
