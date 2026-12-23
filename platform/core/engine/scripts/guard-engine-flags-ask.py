#!/usr/bin/env python3
"""Asks the engine's command socket about Chromium's flags, as the launcher does.

`state <socket> <flag>` prints what a flag is set to:
`<chosen> <running> <on> <reason it is locked, or open> <left out, or in>`.
`set <socket> <flag> <option>` and `reset <socket>` print the reply's type.
"""

import json
import socket
import sys


def ask(path, command):
    """Sends one command and returns its reply."""
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as engine:
        engine.settimeout(30)
        engine.connect(path)
        engine.sendall(json.dumps({**command, "version": 1}).encode() + b"\n")
        reply = b""
        while not reply.endswith(b"\n"):
            chunk = engine.recv(65536)
            if not chunk:
                break
            reply += chunk
    return json.loads(reply)


def state(listed, flag):
    """What `flag` is set to in an `engine_flags` reply."""
    found = [each for each in listed.get("flags", []) if each["id"] == flag]
    if not found:
        return "missing"
    [each] = found
    locked = each.get("unavailable")
    return " ".join(
        [
            str(each["chosen"]),
            str(each["running"]),
            {True: "on", False: "off", None: "switch"}[each.get("on")],
            "open" if locked is None else locked["reason"],
            "out" if listed["left_out"] else "in",
        ]
    )


def main():
    """Runs the command its arguments name."""
    what, path, *rest = sys.argv[1:]
    if what == "state":
        print(state(ask(path, {"type": "engine_flags"}), rest[0]))
    elif what == "set":
        command = {
            "type": "set_engine_flag",
            "flag": rest[0],
            "option": int(rest[1]),
        }
        print(ask(path, command)["type"])
    elif what == "reset":
        print(ask(path, {"type": "reset_engine_flags"})["type"])
    else:
        sys.exit(f"no such question: {what}")


if __name__ == "__main__":
    main()
