#!/usr/bin/env python3
"""The supervisor's end of the command socket, for guard-trial-card.sh.

Sends one command and prints the reply's line. `show` waits for the card to go.
"""

import argparse
import json
import socket
import sys

COMMANDS = {
    "show": {"type": "show_trial_card", "version": 1, "trying": "Harbor",
             "back_to": "Manganese"},
    "hide": {"type": "hide_trial_card", "version": 1},
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--socket", required=True)
    parser.add_argument("command", choices=sorted(COMMANDS))
    arguments = parser.parse_args()
    with socket.socket(socket.AF_UNIX) as connection:
        connection.connect(arguments.socket)
        connection.sendall(
            (json.dumps(COMMANDS[arguments.command]) + "\n").encode())
        reply = json.loads(connection.makefile().readline())
    print(json.dumps(reply, sort_keys=True), flush=True)


if __name__ == "__main__":
    sys.exit(main())
