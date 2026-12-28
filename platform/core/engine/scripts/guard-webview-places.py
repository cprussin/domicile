#!/usr/bin/env python3
"""Reads both halves of guard-webview-places.sh's desk as its page changes.

Each step waits until the left half (the page) and the right half (its place)
are the colors it expects, up to `--tries` half seconds, and prints
`<step>=ok`. The first that isn't prints `<step>=<left>/<right>`, and ends it.
"""

import argparse
import base64
import json
import struct
import sys
import time
import urllib.request
import zlib

from guard_webview_devtools import command, connect, shell_target

GREEN, BLUE, CYAN = (0, 255, 0), (0, 0, 255), (0, 255, 255)
MAGENTA, ORANGE = (255, 0, 255), (255, 136, 0)


def middle_row(png):
    """The colors of the middle row of an 8-bit RGB or RGBA PNG."""
    offset = 8
    data = b""
    while offset < len(png):
        (length,) = struct.unpack("!I", png[offset : offset + 4])
        kind = png[offset + 4 : offset + 8]
        body = png[offset + 8 : offset + 8 + length]
        if kind == b"IHDR":
            width, height, depth, color = struct.unpack("!IIBB", body[:10])
            if depth != 8 or color not in (2, 6):
                raise SystemExit("the screenshot is not 8-bit RGB or RGBA")
            step = 3 if color == 2 else 4
        elif kind == b"IDAT":
            data += body
        offset += 12 + length
    raw = zlib.decompress(data)
    stride = width * step
    # `step` zeros to the left of each row, and a row of them above the first.
    above = bytearray(step + stride)
    for y in range(height // 2 + 1):
        start = y * (1 + stride)
        how = raw[start]
        row = bytearray(step) + raw[start + 1 : start + 1 + stride]
        if how != 0:
            for i in range(step, len(row)):
                left, up, corner = row[i - step], above[i], above[i - step]
                guess = (0, left, up, (left + up) // 2)[how] if how < 4 else min(
                    (left, up, corner), key=lambda near: abs(left + up - corner - near)
                )
                row[i] = (row[i] + guess) & 255
        above = row
    return [tuple(above[i : i + 3]) for i in range(step, len(above), step)]


class Target:
    """One page of the engine's, over a debugging connection."""

    def __init__(self, url):
        self.connection = connect(url)
        self.identifier = 0

    def ask(self, method, params):
        self.identifier += 1
        answer = command(self.connection, self.identifier, method, params)
        if "result" not in answer or "exceptionDetails" in answer["result"]:
            raise SystemExit("the engine refused %s: %s" % (method, answer))
        return answer["result"]

    def run(self, expression):
        self.ask("Runtime.evaluate", {"expression": expression})

    def halves(self):
        """The colors amid the left half and the right half."""
        # Whole, as a clip of a part leaves out what other processes draw.
        shot = self.ask("Page.captureScreenshot", {"format": "png"})
        row = middle_row(base64.b64decode(shot["data"]))
        return row[len(row) // 4], row[len(row) * 3 // 4]


def page_target(port):
    with urllib.request.urlopen(
        "http://127.0.0.1:%d/json/list" % port, timeout=30
    ) as answer:
        for target in json.load(answer):
            if target.get("url", "").endswith("/page"):
                return target["webSocketDebuggerUrl"]
    raise SystemExit("the page has no debugging target")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--tries", type=int, default=60)
    args = parser.parse_args()

    shell = Target(shell_target(args.port))

    def shows(step, left, right):
        seen = None
        for _ in range(args.tries):
            seen = shell.halves()
            if seen[0] == left and (right is None or seen[1] == right):
                print("%s=ok" % step, end=" ")
                return
            time.sleep(0.5)
        print("%s=%s/%s" % (step, "#%02x%02x%02x" % seen[0], "#%02x%02x%02x" % seen[1]))
        sys.exit(0)

    shows("drawn", GREEN, None)
    page = Target(page_target(args.port))
    shell.run("guardOpen()")
    shell.run("guardScroll(1000)")
    shows("twice", GREEN, BLUE)
    page.run("document.getElementById('turns').style.background = '#f0f'")
    shows("live", GREEN, MAGENTA)
    page.run("scrollTo(0, 1000)")
    shows("apart", MAGENTA, MAGENTA)
    shell.run("guardScroll(-1000)")
    shows("moved", MAGENTA, GREEN)
    shell.run("guardSwap()")
    shows("swap", GREEN, MAGENTA)
    shell.run("guardScroll(1000000)")
    shows("frame", GREEN, CYAN)
    shell.run("guardScroll(-1000)")
    shows("end", GREEN, MAGENTA)
    page.run("location = '/next'")
    shows("next", ORANGE, ORANGE)
    print("done")


if __name__ == "__main__":
    main()
