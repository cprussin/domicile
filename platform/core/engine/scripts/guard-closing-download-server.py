#!/usr/bin/env python3
"""The page guard-closing-download.sh shows, which starts a download and closes.

  /page          downloads /file, and closes once the file has had time to come
  /page?late=1   downloads /late, whose bytes come LATE_SECONDS later, and
                 closes at once
  /file, /late   the file, as an attachment

A page may close itself when its history holds one entry, as a window just
opened does. Each request is logged to stderr, which the guard keeps.
"""

import argparse
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

# guard-closing-download.sh checks it; keep them in sync.
TEXT = "a file whose page closed"

# Longer than a closed window's page lives (DeskWindows::kLinger).
LATE_SECONDS = 3

PAGE = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>a page that downloads and closes</title>
  </head>
  <body>
    <a id="file" download>download</a>
    <script>
      const late = new URLSearchParams(location.search).has("late");
      const link = document.querySelector("#file");
      link.href = late ? "/late" : "/file";
      addEventListener("load", () => {
        setTimeout(() => {
          console.log(`GUARD page late=${late}`);
          link.click();
          setTimeout(() => close(), late ? 100 : 1000);
        }, 1000);
      });
    </script>
  </body>
</html>
"""


class DownloadsAndCloses(BaseHTTPRequestHandler):
    """Serves the page and its files, and everything else a 404."""

    def do_GET(self):  # noqa: N802 - the name is BaseHTTPRequestHandler's
        path = urlsplit(self.path).path
        if path == "/page":
            self.answer("text/html; charset=utf-8", PAGE, {})
        elif path in ("/file", "/late"):
            if path == "/late":
                time.sleep(LATE_SECONDS)
            self.answer(
                "text/plain; charset=utf-8",
                TEXT,
                {"Content-Disposition": 'attachment; filename="closing.txt"'},
            )
        else:
            self.send_error(404, "this server has one page and its files")

    def answer(self, kind, text, headers):
        body = text.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        for name, value in headers.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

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

    # 127.0.0.1, not 0.0.0.0: nothing off this machine should reach a guard's
    # fixture.
    server = ThreadingHTTPServer(
        ("127.0.0.1", arguments.port), DownloadsAndCloses
    )
    print(
        "serving a page that downloads and closes on 127.0.0.1:%d"
        % server.server_address[1],
        flush=True,
    )
    server.serve_forever()


if __name__ == "__main__":
    main()
