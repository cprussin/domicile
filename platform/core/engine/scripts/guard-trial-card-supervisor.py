#!/usr/bin/env python3
"""The supervisor's end of the command socket, for guard-trial-card.sh.

Sends one command and prints the reply's line. `show` waits for a pick
or for the card to go.
"""

import argparse
import json
import socket
import sys

COMMANDS = {
    "show": {"type": "show_trial_card", "trying": "Harbor",
             "back_to": "Manganese", "changes": None},
    "show-changes": {"type": "show_trial_card", "trying": "Harbor",
                     "back_to": "Manganese",
                     "changes": {"made": 0, "changing": False, "note": None}},
    "hide": {"type": "hide_trial_card"},
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--socket", required=True)
    parser.add_argument("command", choices=sorted(COMMANDS))
    parser.add_argument("revision", type=int)
    arguments = parser.parse_args()
    with socket.socket(socket.AF_UNIX) as connection:
        connection.connect(arguments.socket)
        command = {**COMMANDS[arguments.command], "version": 1,
                   "revision": arguments.revision}
        connection.sendall((json.dumps(command) + "\n").encode())
        reply = json.loads(connection.makefile().readline())
    print(json.dumps(reply, sort_keys=True), flush=True)


if __name__ == "__main__":
    sys.exit(main())
