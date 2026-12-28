#!/usr/bin/env python3
"""Ports for guard-shell-stays.sh to see a connection on, before any request.

Takes a name for each port and prints `ports <name>=<address>,...` once it
listens, then `reached <name>` for each TCP connection or UDP packet. It never
answers, so a TLS or STUN client gets no further.
"""

import selectors
import socket
import sys


def listen(names):
    ports = selectors.DefaultSelector()
    taken = []
    for name in names:
        tcp = socket.create_server(("127.0.0.1", 0))
        port = tcp.getsockname()[1]
        udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        udp.bind(("127.0.0.1", port))
        ports.register(tcp, selectors.EVENT_READ, name)
        ports.register(udp, selectors.EVENT_READ, name)
        taken.append(f"{name}=https://127.0.0.1:{port}")
    print("ports " + ",".join(taken), flush=True)
    return ports


def main(names):
    ports = listen(names)
    held = []
    while True:
        for ready, _ in ports.select():
            if ready.fileobj.type == socket.SOCK_STREAM:
                # Held open: a client that is cut off tries again.
                held.append(ready.fileobj.accept()[0])
            else:
                ready.fileobj.recv(2048)
            print(f"reached {ready.data}", flush=True)


if __name__ == "__main__":
    main(sys.argv[1:])
