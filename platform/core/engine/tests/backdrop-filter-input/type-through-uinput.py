#!/usr/bin/env python3
"""Types words through a /dev/uinput keyboard, one key at a fixed pace.

For the check in docs/HARDWARE-CHECKS.md#input-latency-under-backdrop-filters:

    sudo ./type-through-uinput.py --tab kitty chrome files terminal notes code

A key goes through the kernel, libinput and the compositor, as a person's
would. Takes lowercase letters only. Presses Space before each word, which the
fixture shell takes as "clear the box", and with --tab presses Tab once first,
which turns its filters off or on. Needs write access to /dev/uinput.

The codes are key positions on a US layout: under another keymap the letters
typed differ (on AZERTY, `a` types `q`), so load a US keymap for the run.
"""

import argparse
import fcntl
import os
import struct
import time

# From linux/uinput.h and linux/input-event-codes.h.
UI_SET_EVBIT = 0x40045564
UI_SET_KEYBIT = 0x40045565
UI_DEV_SETUP = 0x405C5503
UI_DEV_CREATE = 0x5501
EV_SYN = 0x00
EV_KEY = 0x01
SYN_REPORT = 0
BUS_VIRTUAL = 0x06
KEY_TAB = 15
KEY_SPACE = 57

KEYS = {
    "q": 16, "w": 17, "e": 18, "r": 19, "t": 20, "y": 21, "u": 22, "i": 23,
    "o": 24, "p": 25, "a": 30, "s": 31, "d": 32, "f": 33, "g": 34, "h": 35,
    "j": 36, "k": 37, "l": 38, "z": 44, "x": 45, "c": 46, "v": 47, "b": 48,
    "n": 49, "m": 50,
}

# The compositor finds a new keyboard through libinput, which takes a moment.
SETTLE_SECONDS = 1.0


def emit(fd, kind, code, value):
    """Writes one `struct input_event`; the kernel stamps its time."""
    os.write(fd, struct.pack("llHHi", 0, 0, kind, code, value))


def tap(fd, code):
    """Presses and releases one key, each in its own report."""
    for value in (1, 0):
        emit(fd, EV_KEY, code, value)
        emit(fd, EV_SYN, SYN_REPORT, 0)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--pace-ms", type=int, default=400)
    parser.add_argument("--tab", action="store_true")
    parser.add_argument("words", nargs="+")
    args = parser.parse_args()
    codes = [KEY_TAB] if args.tab else []
    for word in args.words:
        codes += [KEY_SPACE] + [KEYS[key] for key in word]

    # The kernel removes the keyboard when this process exits and the file
    # closes, however it exits.
    fd = os.open("/dev/uinput", os.O_WRONLY)
    fcntl.ioctl(fd, UI_SET_EVBIT, EV_KEY)
    for code in sorted([KEY_TAB, KEY_SPACE, *KEYS.values()]):
        fcntl.ioctl(fd, UI_SET_KEYBIT, code)
    setup = struct.pack(
        "<HHHH80sI", BUS_VIRTUAL, 0, 0, 0, b"domicile-backdrop-filter-typist", 0
    )
    fcntl.ioctl(fd, UI_DEV_SETUP, setup)
    fcntl.ioctl(fd, UI_DEV_CREATE)
    time.sleep(SETTLE_SECONDS)
    for code in codes:
        tap(fd, code)
        time.sleep(args.pace_ms / 1000)


if __name__ == "__main__":
    main()
