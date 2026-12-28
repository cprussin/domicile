#!/usr/bin/env python3
"""Serves the page guard-webview-reload-cache.sh loads.

  /page       a page with one script. Never cached.
  /script.js  the script, which a cache may keep for an hour.

Prints `asked-for page` or `asked-for script` for each request, and
`script-no-cache` for a script asked for past any cache on the way.
"""

import argparse
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PAGE = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>a page for the reload cache guard</title>
    <script src="/script.js"></script>
  </head>
  <body></body>
</html>
"""

SCRIPT = "document.documentElement.dataset.ran = 'yes';"


class OnePage(BaseHTTPRequestHandler):
    """Answers the paths above, and everything else with a 404."""

    def answer(self, content_type, body, cache):
        encoded = body.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):  # noqa: N802 - the name is BaseHTTPRequestHandler's
        # Flushed, since the guard reads it while this server runs.
        if self.path == "/page":
            print("asked-for page", flush=True)
            self.answer("text/html; charset=utf-8", PAGE, "no-store")
        elif self.path == "/script.js":
            past = self.headers.get("Cache-Control") == "no-cache"
            print("asked-for script%s" % ("-no-cache" if past else ""), flush=True)
            self.answer("text/javascript", SCRIPT, "max-age=3600")
        else:
            self.send_error(404, "this server has one page and its script")

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--port",
        type=int,
        required=True,
        help="0 for any free one; the serving line names the one taken",
    )
    arguments = parser.parse_args()

    # Loopback only: nothing outside this machine should reach the fixture.
    server = ThreadingHTTPServer(("127.0.0.1", arguments.port), OnePage)
    # Flushed before serve_forever, since the guard waits for this line.
    print(
        "serving /page on 127.0.0.1:%d" % server.server_address[1],
        flush=True,
    )
    server.serve_forever()


if __name__ == "__main__":
    main()
