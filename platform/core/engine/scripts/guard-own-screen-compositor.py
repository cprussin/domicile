#!/usr/bin/env python3
"""The compositor's end of the control socket, for guard-own-screen.sh.

It answers `hello` with a `welcome`. Once the file `<socket>.ask` exists, it
sends one `ask_about_shell` question about the shell, and takes it back once it
is answered, as the compositor does. It prints each `answer_about_shell` as
`answered: <id> <answer>`.
"""

import argparse
import json
import os
import select
import socket
import sys

import guard_browser_profiles

QUESTION = {
    "id": 7,
    "name": "Guard",
    "shell": "github:guard/shell",
    "first_use": True,
    "permissions": [{"permission": "clicks"}, {"permission": "keys"}],
}

# How often it looks for the file, in seconds.
LOOK_EVERY = 0.1


def send(connection, message):
    connection.sendall((json.dumps(message) + "\n").encode("utf-8"))
    print("sent: %s" % json.dumps(message), flush=True)


def heard(connection, line):
    message = json.loads(line)
    if message.get("type") == "hello":
        send(connection, {"type": "welcome", "protocol_version": 1})
        send(connection, guard_browser_profiles.message())
    elif message.get("type") == "answer_about_shell":
        print("answered: %s %s" % (message.get("id"),
                                   json.dumps(message.get("answer"),
                                              sort_keys=True)), flush=True)
        send(connection, {"type": "ask_about_shell", "question": None})


def hold(connection, ask):
    """Serves one channel until it goes away."""
    asked = False
    remainder = b""
    while True:
        if not asked and os.path.exists(ask):
            asked = True
            send(connection, {"type": "ask_about_shell", "question": QUESTION})
        if not select.select([connection], [], [], LOOK_EVERY)[0]:
            continue
        chunk = connection.recv(65536)
        if not chunk:
            return
        remainder += chunk
        while b"\n" in remainder:
            line, remainder = remainder.split(b"\n", 1)
            heard(connection, line)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--socket", required=True, help="path to bind")
    arguments = parser.parse_args()
    listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    listener.bind(arguments.socket)
    listener.listen(4)
    print("listening on %s" % arguments.socket, flush=True)
    while True:
        connection, _ = listener.accept()
        with connection:
            hold(connection, arguments.socket + ".ask")


if __name__ == "__main__":
    sys.exit(main())
