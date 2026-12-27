#!/usr/bin/env python3
"""A screen saver service for guard-wake-lock-server-restart.sh, or the page it
shows.

With `--first-cookie`, it takes org.freedesktop.ScreenSaver on the session bus,
numbers each Inhibit from that cookie, and prints:

  took org.freedesktop.ScreenSaver
  INHIBIT <cookie> <reason>
  UNINHIBIT <cookie>

Without it, it serves a page that keeps the screen awake with a wake lock until
`/release` is asked for. The page logs to the console, which the engine writes
to its log: `GUARD locked`, `GUARD let-go`, or `GUARD refused <why>`.
"""

import argparse
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from guard_dbus_wire import METHOD_CALL, Bus, Reader, Writer

NAME = "org.freedesktop.ScreenSaver"

PAGE = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>a page that keeps the screen awake</title>
  </head>
  <body>
    <script type="module">
      try {
        const lock = await navigator.wakeLock.request("screen");
        lock.addEventListener("release", () => {
          console.log("GUARD let-go");
        });
        console.log("GUARD locked");
        await fetch("/asked-to-release");
        await lock.release();
      } catch (error) {
        console.log(`GUARD refused ${error}`);
      }
    </script>
  </body>
</html>
"""


def serve_screen_saver(address, cookie):
    bus = Bus(address)
    bus.call_bus("Hello")
    name = Writer()
    name.string(NAME)
    name.uint32(4)  # DBUS_NAME_FLAG_DO_NOT_QUEUE
    bus.call_bus("RequestName", "su", bytes(name.data))
    answer = bus.receive()
    while answer.get("reply_serial") != bus.serial:
        answer = bus.receive()
    if Reader(answer["body"]).take("u") != 1:  # PRIMARY_OWNER
        sys.exit(f"{NAME} is taken")
    print(f"took {NAME}", flush=True)
    while True:
        message = bus.receive()
        if message["kind"] != METHOD_CALL or message.get("interface") != NAME:
            continue
        read = Reader(message["body"])
        if message.get("member") == "Inhibit":
            read.take("s")
            print(f"INHIBIT {cookie} {read.take('s')}", flush=True)
            body = Writer()
            body.uint32(cookie)
            bus.reply(message, "u", bytes(body.data))
            cookie += 1
        elif message.get("member") == "UnInhibit":
            print(f"UNINHIBIT {read.take('u')}", flush=True)
            bus.reply(message, "", b"")


RELEASE = threading.Event()


class Page(BaseHTTPRequestHandler):
    """Answers `/`, `/release`, and `/asked-to-release` once `/release` was
    asked for. Everything else is a 404."""

    def do_GET(self):  # noqa: N802 - the name is BaseHTTPRequestHandler's
        if self.path == "/":
            self.answer(PAGE, "text/html; charset=utf-8")
        elif self.path == "/release":
            RELEASE.set()
            self.answer("", "text/plain")
        elif self.path == "/asked-to-release":
            RELEASE.wait()
            self.answer("", "text/plain")
        else:
            self.send_error(404, "this server has one page")

    def answer(self, text, kind):
        body = text.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        # To stderr, which the guard keeps.
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--first-cookie", type=int)
    arguments = parser.parse_args()

    if arguments.first_cookie is not None:
        address = os.environ.get("DBUS_SESSION_BUS_ADDRESS", "")
        if "unix:path=" not in address:
            print("DBUS_SESSION_BUS_ADDRESS names no unix:path= bus", file=sys.stderr)
            return 1
        serve_screen_saver(address, arguments.first_cookie)

    # 127.0.0.1, not 0.0.0.0: nothing off this machine should reach a guard's
    # fixture.
    server = ThreadingHTTPServer(("127.0.0.1", 0), Page)
    print(
        "serving a page that keeps the screen awake on 127.0.0.1:%d"
        % server.server_address[1],
        flush=True,
    )
    server.serve_forever()
    return 0


if __name__ == "__main__":
    sys.exit(main())
