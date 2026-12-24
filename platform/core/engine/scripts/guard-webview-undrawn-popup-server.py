#!/usr/bin/env python3
"""Serves the pages guard-webview-undrawn-popup.sh opens.

  /page   opens /popup in a window of its own as it loads. Logs `GUARD
          page-handle=B` for whether window.open() returned a window.
  /popup  asks for a dark background before its first paint, and starts a WebXR
          session. Logs `GUARD popup-loaded` and takes the title the shell
          waits for once it has.

Served over HTTP because `crux` cannot reach arbitrary hosts.
"""

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PAGES = {
    "/page": """<!doctype html>
<title>a page that opens a window</title>
<script>
  const opened = window.open("/popup", "_blank", "popup");
  console.log(`GUARD page-handle=${opened !== null}`);
</script>
""",
    "/popup": """<!doctype html>
<meta name="color-scheme" content="dark" />
<title>a window</title>
<script type="module">
  await navigator.xr.requestSession("inline");
  console.log("GUARD popup-loaded");
  document.title = "done undrawn";
</script>
""",
}


class Pages(BaseHTTPRequestHandler):
    """Answers the paths above, and everything else with a 404."""

    def do_GET(self):
        page = PAGES.get(self.path)
        if page is None:
            self.send_error(404)
        else:
            body = page.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, required=True, help="0 for any free one")
    server = ThreadingHTTPServer(("127.0.0.1", parser.parse_args().port), Pages)
    # Flushed before serve_forever, since the guard waits for this line.
    print("serving /page on 127.0.0.1:%d" % server.server_address[1], flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
