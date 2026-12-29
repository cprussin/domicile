#!/usr/bin/env python3
"""The pages guard-webview-places.sh draws twice.

- /page   1000 pixels each of green, blue and a frame of another site. The blue
          has a corner whose clip-path is animated, which cc draws as a paint
          worklet.
- /frame  cyan, all over.
- /next   orange, all over.

127.0.0.1 and localhost are the two sites, so the frame has a process, and a
surface, of its own.
"""

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BAND = "display:block;width:100%%;height:1000px;border:0;background:%s"
PAGES = {
    "/page": '<div style="%s"></div><div id="turns" style="%s"></div>'
    % (BAND % "#0f0", BAND % "#00f")
    + '<iframe style="%s"></iframe>' % (BAND % "#fff")
    + "<style>@keyframes clip{to{clip-path:inset(20%)}}"
    "#clips{position:absolute;top:1000px;width:40px;height:40px;"
    "background:#fff;clip-path:inset(0);animation:clip 1s infinite}</style>"
    '<div id="clips"></div>'
    + "<script>document.querySelector('iframe').src ="
    " `http://localhost:${location.port}/frame`;</script>",
    "/frame": '<html style="background:#0ff">',
    "/next": '<html style="background:#f80">',
}


class Pages(BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802 - the name is BaseHTTPRequestHandler's
        page = PAGES.get(self.path)
        if page is None:
            self.send_error(404)
            return
        body = ("<!doctype html><title>page</title>"
                "<style>body{margin:0}</style>" + page).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--port",
        type=int,
        required=True,
        help="0 for any free one; the serving line names the one taken",
    )
    server = ThreadingHTTPServer(("127.0.0.1", parser.parse_args().port), Pages)
    print(f"serving two sites on 127.0.0.1:{server.server_address[1]}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
