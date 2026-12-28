#!/usr/bin/env python3
"""Serves guard-extension-popup-escape.sh its popup's page, at /page.

The page is a focused `<select>`. It logs `GUARD guest-loaded`, `GUARD list
open` and `GUARD list closed` as its list opens and closes, and:

  k   starts or stops using Escape itself, logging `GUARD keeps BOOL`. Each
      Escape it uses logs `GUARD kept`.
  h   logs `GUARD hangs`, and hangs for 15 seconds.
"""

import argparse
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HTML = """<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>a popup with a list</title></head>
  <body>
    <select autofocus><option>one</option><option>two</option></select>
    <script>
      const say = (what) => {
        console.log(`GUARD ${what}`);
      };
      const list = document.querySelector("select");
      let open = false;
      setInterval(() => {
        if (list.matches(":open") !== open) {
          open = !open;
          say(`list ${open ? "open" : "closed"}`);
        }
      }, 50);
      let keeps = false;
      addEventListener("keydown", (event) => {
        if (event.key === "k") {
          keeps = !keeps;
          say(`keeps ${keeps}`);
        } else if (event.key === "Escape" && keeps) {
          event.preventDefault();
          say("kept");
        } else if (event.key === "h") {
          say("hangs");
          // After the log line leaves this process.
          setTimeout(() => {
            const until = performance.now() + 15000;
            while (performance.now() < until) {}
          }, 200);
        }
      });
      list.focus();
      say("guest-loaded");
    </script>
  </body>
</html>
"""

PAGES = {"/page": HTML}


class OnePage(BaseHTTPRequestHandler):
    """Answers the paths above, and everything else with a 404."""

    def do_GET(self):  # noqa: N802 - the name is BaseHTTPRequestHandler's
        page = PAGES.get(self.path)
        if page is None:
            self.send_error(404, "this server has one page and that is not it")
            return

        encoded = page.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        # So a run is never served a cached page from an earlier run.
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(encoded)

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
        "serving %s on 127.0.0.1:%d" % (" ".join(PAGES), server.server_address[1]),
        flush=True,
    )
    server.serve_forever()


if __name__ == "__main__":
    main()
