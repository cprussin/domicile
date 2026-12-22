#!/usr/bin/env python3
"""Serves the page guard-hidden-elements.sh hides a part of.

The page has one `.promo`, which its own style shows with `!important`, and
says in its address whether it is hidden, for the guard's shell to read:

  #first=X&now=X

each X `hidden` or `shown`: `first` as its first script found it, before the
page had drawn, and `now` as it is, read every tenth of a second.

Served on loopback because crux cannot reach outside hosts.
"""

import argparse
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

PATH = "/page"

PAGE = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>a page with a part to hide</title>
    <style>
      .promo {
        display: block !important;
      }
    </style>
  </head>
  <body>
    <p>an article</p>
    <div class="promo">Subscribe</div>
    <script>
      const promo = document.querySelector(".promo");
      const read = () =>
        getComputedStyle(promo).display === "none" ? "hidden" : "shown";
      const first = read();
      const say = () => {
        const said = `#first=${first}&now=${read()}`;
        if (location.hash !== said) {
          history.replaceState(null, "", said);
        }
      };
      say();
      setInterval(say, 100);
    </script>
  </body>
</html>
"""


class ServesThePage(BaseHTTPRequestHandler):
    """Answers PATH, whatever its query, with the page."""

    def do_GET(self):  # noqa: N802 - the name is BaseHTTPRequestHandler's
        if urlsplit(self.path).path != PATH:
            self.send_error(404, "this server has one page: " + PATH)
            return

        body = PAGE.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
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

    server = ThreadingHTTPServer(("127.0.0.1", arguments.port), ServesThePage)
    # Flushed before serve_forever, because the guard waits on this line.
    print("serving %s on 127.0.0.1:%d" % (PATH, server.server_address[1]), flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
