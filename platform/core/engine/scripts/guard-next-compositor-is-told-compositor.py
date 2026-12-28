#!/usr/bin/env python3
"""The compositor's end of the control socket, for
guard-next-compositor-is-told.sh.

The first channel to ask for files is hung up on, once it has said everything
the page asks for: that compositor went with the question. The next channel
takes its place. For each line a channel says it prints `<channel> said:
<type>`, counting channels from 1.
"""

import argparse
import json
import os
import socket
import sys

import guard_browser_profiles

# The last thing guard-next-compositor-is-told.js says.
LAST = "search_files"


def send(connection, message):
    connection.sendall((json.dumps(message) + "\n").encode("utf-8"))


def lines(connection):
    remainder = b""
    while chunk := connection.recv(65536):
        remainder += chunk
        while b"\n" in remainder:
            line, remainder = remainder.split(b"\n", 1)
            yield json.loads(line)


def serve(path):
    if os.path.exists(path):
        os.unlink(path)
    listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    listener.bind(path)
    listener.listen(4)
    print("listening on %s" % path, flush=True)
    channel = 0
    while True:
        connection, _ = listener.accept()
        channel += 1
        with connection:
            for message in lines(connection):
                kind = message.get("type")
                print("%d said: %s" % (channel, kind), flush=True)
                if kind == "hello":
                    send(connection, {"type": "welcome", "protocol_version": 1})
                    send(connection, guard_browser_profiles.message())
                elif kind == LAST and channel == 1:
                    break
        print("%d went away" % channel, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--socket", required=True, help="path to bind")
    try:
        serve(parser.parse_args().socket)
    except KeyboardInterrupt:
        return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
