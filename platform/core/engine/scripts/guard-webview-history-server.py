#!/usr/bin/env python3
"""Serves /one, /two, their icons and /slow for guard-webview-history.sh.

  /one    where the window starts
  /two    where it goes next
  /one.png, /two.png  their icons, told apart by width
  /slow   answers after --slow-seconds, or never if the browser hangs up

- Pages log `GUARD guest-shown path=… serial=… persisted=…` on `pageshow`, so
  a bfcache restore is reported too.
- The serial is per response, so a reload is distinguishable from no change
  and from a bfcache restore.
"""

import argparse
import select
import struct
import sys
import threading
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# guard-webview-history.js navigates to these paths and the guard compares
# them. Not "/", so a stray request gets a 404.
FAST_PATHS = ("/one", "/two")
SLOW_PATH = "/slow"
# Each page's icon, by its width: the shell reads the width.
ICON_WIDTHS = {"/one.png": 16, "/two.png": 32}

PAGE = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>{path}</title>
    <!-- What the element's `favicon` must hold. -->
    <link rel="icon" href="{path}.png" />
  </head>
  <body>
    <script>
      // `pageshow` and not the top of the script: a page restored from the
      // back/forward cache runs no script again, and that restore is one of
      // the navigations under test.
      addEventListener("pageshow", (event) => {{
        console.log(
          `GUARD guest-shown path={path} serial={serial}` +
            ` persisted=${{event.persisted}}`,
        );
      }});
    </script>
  </body>
</html>
"""


def png(width):
    """A blue square, `width` pixels on a side."""

    def chunk(name, data):
        body = name + data
        return (
            struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))
        )

    row = b"\0" + b"\x20\x40\xc0" * width
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, width, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(row * width))
        + chunk(b"IEND", b"")
    )


class HasAHistory(BaseHTTPRequestHandler):
    """Answers the paths above, and everything else with a 404."""

    # Set by main(): BaseHTTPRequestHandler is instantiated per request.
    slow_seconds = 0.0
    # Guards `served`: ThreadingHTTPServer handles /slow on its own thread
    # while other requests arrive.
    lock = threading.Lock()
    served = 0

    def do_GET(self):  # noqa: N802 - the name is BaseHTTPRequestHandler's
        # Logged on arrival, not on response: BaseHTTPRequestHandler logs
        # after the wait. Tells "stop() canceled it" from "never started".
        sys.stderr.write("asked %s\n" % self.path)

        if self.path == SLOW_PATH:
            # Before any header: stop() can cancel only an uncommitted
            # navigation. A readable socket means the browser hung up; log it
            # now.
            hung_up, _, _ = select.select(
                [self.connection], [], [], self.slow_seconds
            )
            if hung_up:
                sys.stderr.write("abandoned %s\n" % self.path)
                return
        elif self.path in ICON_WIDTHS:
            icon = png(ICON_WIDTHS[self.path])
            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.send_header("Content-Length", str(len(icon)))
            self.end_headers()
            self.wfile.write(icon)
            return
        elif self.path not in FAST_PATHS:
            self.send_error(404, "this server has three pages: /one /two /slow")
            return

        with HasAHistory.lock:
            HasAHistory.served += 1
            serial = HasAHistory.served

        body = PAGE.format(path=self.path, serial=serial).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        # So a back-navigation reloads rather than replaying cached bytes.
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        # Logged so the guard can tell "stop() canceled /slow" from "never
        # requested".
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--port",
        type=int,
        required=True,
        help="0 for any free one; the serving line names the one taken",
    )
    parser.add_argument(
        "--slow-seconds",
        type=float,
        required=True,
        help="how long %s waits before it answers" % SLOW_PATH,
    )
    arguments = parser.parse_args()

    HasAHistory.slow_seconds = arguments.slow_seconds
    # Loopback only: nothing off this machine should reach a test fixture.
    server = ThreadingHTTPServer(("127.0.0.1", arguments.port), HasAHistory)
    # Flushed before serve_forever, because guards wait on this line.
    print(
        "serving /one /two /slow on 127.0.0.1:%d, %s after %gs"
        % (server.server_address[1], SLOW_PATH, arguments.slow_seconds),
        flush=True,
    )
    server.serve_forever()


if __name__ == "__main__":
    main()
