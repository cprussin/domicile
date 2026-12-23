#!/usr/bin/env python3
"""Serves the page whose links and controls guard-webview-hint-targets.sh lists
and presses.

  /page     what a press reaches: a link to /next, a button in a closed shadow
            tree, and an iframe of another site (localhost, where the page is
            127.0.0.1) with a button. And what none does: a link below the
            fold, a link under a cover, and a disabled button.
  /inert    the same page without the iframe, all of it `inert`, for the
            control
  /frame    the iframe's page
  /next     the page the link goes to

The pages log to the console, which the engine writes to its log:

  GUARD page-loaded                     /page, with its iframe, or /inert loaded
  GUARD clicked what=… trusted=…        an element heard a click
  GUARD next-loaded opened=…            /next loaded, and whether in a window
                                        of its own (its history is empty)
"""

import argparse
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SHARED = """
      const say = (what) => {
        console.log(`GUARD ${what}`);
      };
      const hear = (element, what) => {
        element.addEventListener("click", (event) => {
          say(`clicked what=${what} trusted=${event.isTrusted}`);
        });
      };
"""

PAGE = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>links and controls</title>
  </head>
  <body%(inert)s style="margin: 0">
    <p><a id="link" href="/next">a link</a></p>
    <p><button disabled>disabled</button></p>
    <div id="host"></div>
    %(frame)s
    <p style="position: relative; inline-size: 200px">
      <a href="/covered">covered</a>
      <span style="position: absolute; inset: 0; background: white"></span>
    </p>
    <p style="margin-block-start: 5000px"><a href="/below">below</a></p>
    <script>""" + SHARED + """
      hear(document.querySelector("#link"), "link");
      const shadow = document
        .querySelector("#host")
        .attachShadow({ mode: "closed" });
      const button = document.createElement("button");
      button.textContent = "in a shadow tree";
      hear(button, "shadow");
      shadow.append(button);
      addEventListener("load", () => {
        say("page-loaded");
      });
    </script>
  </body>
</html>
"""

IFRAME = """<iframe src="http://localhost:%(port)d/frame" width="300"
      height="100" title="a frame of another site"></iframe>"""

FRAME = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>a frame</title>
  </head>
  <body>
    <button>in a frame</button>
    <script>""" + SHARED + """
      hear(document.querySelector("button"), "frame");
    </script>
  </body>
</html>
"""

NEXT = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>next</title>
  </head>
  <body>
    <script>
      console.log(`GUARD next-loaded opened=${history.length === 1}`);
    </script>
  </body>
</html>
"""


class Pages(BaseHTTPRequestHandler):
    """Answers the paths above, and everything else with a 404."""

    def do_GET(self):
        port = self.server.server_address[1]
        pages = {
            "/page": PAGE
            % {"inert": "", "frame": IFRAME % {"port": port}},
            "/inert": PAGE % {"inert": " inert", "frame": ""},
            "/frame": FRAME,
            "/next": NEXT,
        }
        page = pages.get(self.path)
        if page is None:
            self.send_error(404)
        else:
            body = page.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    def log_message(self, format, *args):
        print("request %s" % (format % args), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=0)
    port = parser.parse_args().port
    server = ThreadingHTTPServer(("127.0.0.1", port), Pages)
    print("serving /page on 127.0.0.1:%d" % server.server_address[1], flush=True)
    server.serve_forever()


if __name__ == "__main__":
    sys.exit(main())
