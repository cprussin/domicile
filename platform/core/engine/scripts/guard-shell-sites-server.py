#!/usr/bin/env python3
"""Serves the site guard-shell-sites.sh lets a shell use, over https.

  /page     a button, and an iframe of another site (localhost, where the page
            is 127.0.0.1) with one of its own
  /frame    the iframe's page
  /away     a redirect to the other site's /landed, which serves nothing
"""

import argparse
import ssl
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PAGE = """<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>the site</title></head>
  <body>
    <button>in the page</button>
    <iframe src="https://localhost:%(port)d/frame" width="300" height="100"
      title="a frame of another site"></iframe>
  </body>
</html>
"""

FRAME = """<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>the other site</title></head>
  <body><button>in the frame</button></body>
</html>
"""


class Pages(BaseHTTPRequestHandler):
    """Answers the paths above, and everything else with a 404."""

    def do_GET(self):
        port = self.server.server_address[1]
        pages = {"/page": PAGE % {"port": port}, "/frame": FRAME}
        if self.path == "/away":
            self.send_response(302)
            self.send_header("Location", "https://localhost:%d/landed" % port)
            self.send_header("Content-Length", "0")
            self.end_headers()
        elif self.path in pages:
            body = pages[self.path].encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_error(404)

    def log_message(self, format, *args):
        print(
            "request host=%s %s" % (self.headers.get("Host"), format % args),
            flush=True,
        )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--cert", required=True, help="a PEM certificate")
    parser.add_argument("--key", required=True, help="its PEM private key")
    arguments = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", arguments.port), Pages)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(arguments.cert, arguments.key)
    server.socket = tls.wrap_socket(server.socket, server_side=True)
    print("serving /page on 127.0.0.1:%d" % server.server_address[1], flush=True)
    server.serve_forever()


if __name__ == "__main__":
    sys.exit(main())
