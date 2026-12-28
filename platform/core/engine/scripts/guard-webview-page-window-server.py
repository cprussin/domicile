#!/usr/bin/env python3
"""Serves the pages guard-webview-page-window.sh opens.

  /page    a page with /frame in it, from another site (`localhost`). Its title
           becomes `read` once both have read their window.
  /frame   the frame.
  /app     the page of an app window. A press on it calls resizeTo() on its own
           window, then opens /popup. The next opens a mini player, with
           document picture-in-picture, and loads the page again a second
           later.
  /popup   resizes its window, then moves it once it has the new size.

Each prints `GUARD <page|frame|app|popup> window=<outer size>+<screenX>+<screenY>`,
and again whenever that changes. /page and /app print `display-mode=<mode>`, the
one of the modes a site tests for that matches.
"""

import argparse
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

DOCUMENT = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>%(name)s</title>
    <script>
      const say = (what) => {
        console.log(`GUARD %(name)s ${what}`);
      };
      // Runs `then` on what `read` gives, now and each time it changes. None of
      // what is read here has an event for every change.
      const watch = (read, then) => {
        let last;
        setInterval(() => {
          const reading = read();
          if (reading !== last) {
            last = reading;
            then(reading);
          }
        }, 50);
      };
    </script>
  </head>
  <body>%(body)s</body>
</html>
"""

WINDOW = """
    <script>
      watch(
        () => `window=${outerWidth}x${outerHeight}+${screenX}+${screenY}`,
        (reading) => {
          say(reading);
          %(then)s
        },
      );
    </script>
"""

DISPLAY_MODE = """
    <script>
      watch(
        () =>
          ["browser", "standalone", "minimal-ui", "fullscreen"].filter(
            (mode) => matchMedia(`(display-mode: ${mode})`).matches,
          ).join(),
        (reading) => {
          say(`display-mode=${reading}`);
        },
      );
    </script>
"""

PAGE = """
    <iframe src="http://localhost:%(port)d/frame"></iframe>
    <script>
      // The frame says once it has read its window. The page has by then.
      addEventListener("message", () => {
        document.title = "read";
      });
    </script>
"""


# Asks for its own window first: Chrome lets only the popup move.
APP = """
    <script>
      const openMiniPlayer = async () => {
        await documentPictureInPicture.requestWindow({
          height: 140,
          width: 260,
        });
        say("mini-player open");
        setTimeout(() => {
          location.reload();
        }, 1000);
      };
      let pressed = false;
      addEventListener("mousedown", () => {
        if (pressed) {
          openMiniPlayer();
        } else {
          pressed = true;
          resizeTo(700, 500);
          open("/popup", "_blank", "width=240,height=160");
        }
      });
      say("ready");
    </script>
"""

# Each step waits for the page to read the box it had before.
POPUP = """if (reading.startsWith("window=320x200")) {
            resizeTo(300, 180);
          } else if (reading.startsWith("window=300x180") && screenX !== 500) {
            moveTo(500, 400);
          }"""


def body_of(path, port):
    """The body of the page at `path`, or None for a path with none."""
    if path == "/page":
        return PAGE % {"port": port} + WINDOW % {"then": ""} + DISPLAY_MODE
    if path == "/frame":
        return WINDOW % {"then": 'parent.postMessage("read", "*");'}
    if path == "/app":
        return WINDOW % {"then": ""} + DISPLAY_MODE + APP
    if path == "/popup":
        return WINDOW % {"then": POPUP}
    return None


class Pages(BaseHTTPRequestHandler):
    """Answers the paths above, and everything else with a 404."""

    def do_GET(self):  # noqa: N802 - the name is BaseHTTPRequestHandler's
        path = urlparse(self.path).path
        body = body_of(path, self.server.server_address[1])
        if body is None:
            self.send_error(404, "this server has no such page")
            return
        encoded = (DOCUMENT % {"name": path[1:], "body": body}).encode("utf-8")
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
    server = ThreadingHTTPServer(("127.0.0.1", arguments.port), Pages)
    # Flushed before serve_forever, since the guard waits for this line.
    print("serving /page on 127.0.0.1:%d" % server.server_address[1], flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
