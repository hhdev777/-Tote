# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
"""The colours of regions, categories and brands, as lib/colors.ts gives them: change both together (scripts/check-colors.mjs compares them)."""
import json
from pathlib import Path

PALETTE = json.loads((Path(__file__).parent.parent / "lib" / "colors.json").read_text("utf-8"))
SHADES, RESERVED = 20, "#257de0"


def shade(at):
    """The colours in the order they are given: the list, then darker ones of it, then paler ones."""
    step, half, base = at // len(PALETTE), SHADES // 2, PALETTE[at % len(PALETTE)]
    parts = [int(base[n:n + 2], 16) for n in (1, 3, 5)]
    return "#" + "".join(f"{c * (24 - step) // 24 if step <= half else c + (255 - c) * (step - half) // 24:02x}" for c in parts)


EVERY = dict.fromkeys(color for color in map(shade, range(len(PALETTE) * (SHADES + 1))) if color != RESERVED)


def is_color(color):
    return color in EVERY


def next_color(taken):
    """The first colour that is free."""
    for color in EVERY:
        if color not in taken:
            return color
    at = 0x2040C0  # More than 1,300 in one group
    while f"#{at:06x}" in taken:
        at += 1
    return f"#{at:06x}"
