#!/usr/bin/env python3
"""The compositor's end of the control socket, for guard-extension-installer.sh
and the other extension guards that name a directory.

It answers the browser's `hello` with a `welcome`, the `browser_profiles` it
was given as JSON or a desk's defaults (guard_browser_profiles.py), and one
`extensions` message naming the directories it was given as `unpacked` -- none,
for the installer guard's control -- and the `settings` it was given, as JSON. A profile's `protections` default to
all on, as `domicile-config`'s do. That is what the real compositor sends
at the handshake from a desk's `[browser]` and `[extensions]`, spelled as
`domicile-protocol` spells it (`wire/host-messages.jsonl`).

It says `sent the extensions` once the line is written, which is the guard's
reading of whether the list crossed at all: a run with no mark and no such
line is a channel that never connected, not an installer that did nothing.

With `--list-once FILE DIRECTORY` it sends the list again once FILE exists,
naming DIRECTORY too, as a desk whose config the user edits, and then says
`sent the edited extensions`.

It locks and unlocks the desk when the shell asks, whatever the passphrase.
"""

import argparse
import json
import os
import socket
import sys
import threading
import time

import guard_browser_profiles


def send(connection, message):
    """Write one newline-delimited JSON message and say so."""
    line = json.dumps(message) + "\n"
    connection.sendall(line.encode("utf-8"))
    print("sent: %s" % line.strip(), flush=True)


def send_extensions(connection, unpacked, settings):
    """Send the list, as at the handshake and at each edit of the config."""
    send(
        connection,
        {
            "type": "extensions",
            "web_store": [],
            "unpacked": unpacked,
            "settings": settings,
        },
    )


def send_edited(connection, unpacked, settings, list_once):
    """Send the list again, naming the directory of `list_once` too, once its
    file exists."""
    edited, directory = list_once
    while not os.path.exists(edited):
        time.sleep(0.1)
    send_extensions(connection, unpacked + [directory], settings)
    print("sent the edited extensions", flush=True)


def greet(connection, unpacked, settings, profiles, profiles_after, list_once):
    """Send the welcome, the profiles `profiles_after` seconds later, and the
    list, which `list_once` edits later."""
    send(connection, {"type": "welcome", "protocol_version": 1})
    time.sleep(profiles_after)
    send(connection, guard_browser_profiles.message(profiles))
    print("sent the browser profiles", flush=True)
    send_extensions(connection, unpacked, settings)
    print("sent the extensions", flush=True)
    if list_once is not None:
        threading.Thread(
            target=send_edited,
            args=(connection, unpacked, settings, list_once),
            daemon=True,
        ).start()


def type_of(line):
    """What the browser's `line` is.

    The real compositor says nothing before `hello`. The browser drops
    page-bound lines that arrive before the page binds its end of the channel.
    """
    return json.loads(line).get("type")


def serve(path, unpacked, settings, profiles, profiles_after, list_once):
    """Accept on `path`, send the welcome and the list on `hello`, and read
    until EOF."""
    if os.path.exists(path):
        os.unlink(path)

    listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    listener.bind(path)
    listener.listen(4)
    # Before accept, so a guard waiting on this line is not waiting on a buffer.
    print("listening on %s" % path, flush=True)

    while True:
        connection, _ = listener.accept()
        print("a channel connected", flush=True)
        with connection:
            remainder = b""
            while True:
                chunk = connection.recv(65536)
                if not chunk:
                    break
                remainder += chunk
                while b"\n" in remainder:
                    line, remainder = remainder.split(b"\n", 1)
                    print("said: %s" % line.decode("utf-8", "replace"), flush=True)
                    kind = type_of(line)
                    if kind == "hello":
                        greet(
                            connection,
                            unpacked,
                            settings,
                            profiles,
                            profiles_after,
                            list_once,
                        )
                    elif kind in ("lock", "unlock"):
                        send(
                            connection, {"type": "locked", "locked": kind == "lock"}
                        )
        print("the channel went away", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--socket", required=True, help="path to bind")
    parser.add_argument(
        "--unpacked",
        action="append",
        default=[],
        help="an absolute directory to name as unpacked; repeatable, or none",
    )
    parser.add_argument(
        "--settings",
        default="{}",
        help="each extension's settings by id, as JSON; none by default",
    )
    parser.add_argument(
        "--browser-profiles",
        default=None,
        help="the desk's browser profiles, as the message's JSON without its "
        "type; a desk's defaults, without filter lists, by default",
    )
    parser.add_argument(
        "--profiles-after",
        type=float,
        default=0,
        help="seconds between the welcome and the browser profiles, as a "
        "compositor slower than the shell's first page; none by default",
    )
    parser.add_argument(
        "--list-once",
        nargs=2,
        metavar=("FILE", "DIRECTORY"),
        default=None,
        help="send the list again, naming DIRECTORY too, once FILE exists",
    )
    arguments = parser.parse_args()
    profiles = (
        None
        if arguments.browser_profiles is None
        else guard_browser_profiles.completed(json.loads(arguments.browser_profiles))
    )
    try:
        serve(
            arguments.socket,
            arguments.unpacked,
            json.loads(arguments.settings),
            profiles,
            arguments.profiles_after,
            arguments.list_once,
        )
    except KeyboardInterrupt:
        return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
