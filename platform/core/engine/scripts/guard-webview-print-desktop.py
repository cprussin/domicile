#!/usr/bin/env python3
"""The desktop's print dialogs, as guard-webview-print.sh's engine meets them.

Takes the compositor's portal name on the session bus and serves
com.domicile_desktop.Print (platform/portals/print/src/engine.rs):

- The first page printed is drawn upright on Letter, then turned, then said to
  be printed. Its first drawing is given back as a document to turn into
  pictures.
- The second is drawn once, then canceled.

It prints a line for each step:

  took <name>
  PRINT <page> <title>
  DRAWN <page> <width>x<height>     the drawing's first page, in points
  NOTDRAWN <page> <why>
  STOP <page>
  PICTURE <width>x<height>          the document's first picture, in pixels
  NOPICTURE <why>
"""

import os
import re
import struct
import sys

from guard_dbus_wire import METHOD_CALL, Bus, Reader, Writer

NAME = "org.freedesktop.impl.portal.desktop.domicile"
INTERFACE = "com.domicile_desktop.Print"

DRAW, PRINTED, CANCELED = 0, 1, 2

# Letter upright, in micrometers.
LETTER = (215900, 279400)

# A page's picture, in pixels, at DPI dots an inch.
PICTURE = (1275, 1650)
DPI = 150

# What the first page does, then the second: draw upright or turned, or end.
STEPS = [
    [(DRAW, False), (DRAW, True), (PRINTED, False)],
    [(DRAW, False), (CANCELED, False)],
]

# Where a PWG Raster's first page keeps its width and height: after the magic,
# in cups_page_header2_t.
RASTER_MAGIC = b"RaS2"
RASTER_SIZE_AT = 4 + 372


def say(*what):
    print(*what, flush=True)


def contents(file):
    with os.fdopen(file, "rb") as opened:
        return opened.read()


def step_of(steps):
    """The next of `steps`, as Next and Drawn return it."""
    what, turned = steps.pop(0)
    body = Writer()
    for value in (what, *LETTER, int(turned)):
        body.uint32(value)
    body.uint32(0)  # Every page: an a(uu) with none in it.
    body.align(8)
    return "uuuba(uu)", bytes(body.data)


def page_size(pdf):
    """`<width>x<height>` of the first page in `pdf`."""
    box = re.search(rb"/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]", pdf)
    if not pdf.startswith(b"%PDF-") or box is None:
        return "no-page"
    return "x".join(str(round(float(side))) for side in box.groups())


def picture_size(raster):
    if not raster.startswith(RASTER_MAGIC):
        return "no-raster"
    width, height = struct.unpack_from(">II", raster, RASTER_SIZE_AT)
    return f"{width}x{height}"


class Desktop:
    def __init__(self, bus):
        self.bus = bus
        self.pages = {}
        # NextDocument, waiting for a document.
        self.converter = None
        self.documents = []

    def hand_over(self):
        if self.converter is None or not self.documents:
            return
        read, write = os.pipe()
        call, self.converter = self.converter, None
        body = Writer()
        for value in (1, 0, *PICTURE, DPI):
            body.uint32(value)
        self.bus.reply(call, "uhuuu", bytes(body.data), [read])
        os.close(read)
        with os.fdopen(write, "wb") as document:
            document.write(self.documents.pop())

    def answer(self, call):
        member = call["member"]
        read = Reader(call["body"])
        if member == "NextDocument":
            self.converter = call
            self.hand_over()
            return
        if member == "PrintPage":
            page = len(self.pages) + 1
            say("PRINT", page, read.take("s"))
            self.pages[page] = list(STEPS[min(page, len(STEPS)) - 1])
            body = Writer()
            body.uint32(page)
            self.bus.reply(call, "u", bytes(body.data))
            return
        page = read.take("u")
        if member == "Next":
            self.bus.reply(call, *step_of(self.pages[page]))
        elif member == "Drawn":
            pdf = contents(call["files"][read.take("h")])
            say("DRAWN", page, page_size(pdf))
            self.bus.reply(call, *step_of(self.pages[page]))
            if page == 1 and self.pages[page]:
                self.documents.append(pdf)
                self.hand_over()
        elif member == "NotDrawn":
            say("NOTDRAWN", page, read.take("s"))
            self.pages[page] = [(CANCELED, False)]
            self.bus.reply(call, *step_of(self.pages[page]))
        elif member == "Converted":
            say("PICTURE", picture_size(contents(call["files"][read.take("h")])))
            self.bus.reply(call)
        elif member == "NotConverted":
            say("NOPICTURE", read.take("s"))
            self.bus.reply(call)
        elif member == "Ended":
            pass  # Next and Drawn tell every end here, so this one waits.
        elif member == "Stop":
            say("STOP", page)
            self.bus.reply(call)


def main():
    bus = Bus(os.environ["DBUS_SESSION_BUS_ADDRESS"])
    bus.take_name(NAME)
    say("took", NAME)
    desktop = Desktop(bus)
    while True:
        message = bus.receive()
        if message["kind"] == METHOD_CALL and message.get("interface") == INTERFACE:
            desktop.answer(message)


if __name__ == "__main__":
    sys.exit(main())
