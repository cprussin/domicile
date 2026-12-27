#!/usr/bin/env python3
"""Serves the pages for guard-agent-stays-on-site.sh, on two ports: the site
the agent is kept on, and another origin.

  /start?go=<kind>   one large link, which goes to /landed?go=<kind> on the
                     other origin as <kind> says: a link, a form, a script, a
                     redirect, a new window, a link in a PDF, a dialog it asks
                     by itself, or a link on this one for `within`
  /doc.pdf           a PDF whose one page is a link to /landed?go=pdf there
  /away?go=<kind>    redirects to the other origin's /landed
  /landed?go=<kind>  logs `landed go=<kind>`

Logs `serving /start on 127.0.0.1:<port>` once it listens. Requests are logged
to stderr.
"""

import argparse
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

PAGE = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>%(go)s</title>
    <style>
      body { margin: 0; }
      a, button, embed { display: block; inline-size: 100vw; block-size: 100vh; }
    </style>
  </head>
  <body>
    %(body)s
    <script>
      document.addEventListener("click", () => {
        console.log("GUARD pressed go=%(go)s");
      });
      %(script)s
      addEventListener("load", () => {
        console.log("GUARD start go=%(go)s");
      });
    </script>
  </body>
</html>
"""

LANDED = """<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>landed</title></head>
  <body><script>console.log("GUARD landed go=%s");</script></body>
</html>
"""


def linked_pdf(url):
    """A PDF whose whole page is a link to `url`."""
    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [4 0 R] >>",
        "<< /Type /Annot /Subtype /Link /Rect [0 0 612 792] /Border [0 0 0]"
        " /A << /S /URI /URI (%s) >> >>" % url,
    ]
    pdf = "%PDF-1.4\n"
    offsets = []
    for number, body in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf += "%d 0 obj\n%s\nendobj\n" % (number, body)
    table = len(pdf)
    pdf += "xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    pdf += "".join("%010d 00000 n \n" % offset for offset in offsets)
    pdf += "trailer\n<< /Size %d /Root 1 0 R >>\n" % (len(objects) + 1)
    return pdf + "startxref\n%d\n%%%%EOF\n" % table


def start(go, other):
    """The page for `go`, whose link leads to the origin `other`."""
    landed = "%s/landed?go=%s" % (other, go)
    script = ""
    if go == "form":
        body = '<form method="post" action="%s"><button>go</button></form>' % landed
    elif go == "script":
        body = '<a href="#here">go</a>'
        script = (
            'document.querySelector("a").addEventListener("click", () => {'
            'setTimeout(() => { location.href = "%s"; }, 500); });' % landed
        )
    elif go == "redirect":
        body = '<a href="/away?go=%s">go</a>' % go
    elif go == "window":
        body = '<a href="%s" target="_blank">go</a>' % landed
    elif go == "pdf":
        body = '<embed type="application/pdf" src="/doc.pdf#toolbar=0" />'
    elif go == "dialog":
        body = "<p>asks</p>"
        script = (
            'addEventListener("load", () => { setTimeout(() => {'
            'if (confirm("go?")) { console.log("GUARD pressed go=dialog");'
            ' location.href = "%s"; } }, 500); });' % landed
        )
    elif go == "within":
        body = '<a href="/landed?go=%s">go</a>' % go
    else:
        body = '<a href="%s">go</a>' % landed
    return PAGE % {"go": go, "body": body, "script": script}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        address = urlsplit(self.path)
        go = parse_qs(address.query).get("go", [""])[0]
        if address.path == "/start":
            self.answer(start(go, self.server.other))
        elif address.path == "/away":
            self.send_response(302)
            self.send_header("Location", "%s/landed?go=%s" % (self.server.other, go))
            self.send_header("Content-Length", "0")
            self.end_headers()
        elif address.path == "/doc.pdf":
            pdf = linked_pdf("%s/landed?go=pdf" % self.server.other)
            self.answer(pdf, "application/pdf")
        elif address.path == "/landed":
            print("landed go=%s" % go, flush=True)
            self.answer(LANDED % go)
        else:
            self.send_error(404)

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length", 0)))
        self.do_GET()

    def answer(self, page, kind="text/html; charset=utf-8"):
        body = page.encode()
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=0)
    port = parser.parse_args().port
    site = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    other = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    site.other = other.other = "http://127.0.0.1:%d" % other.server_address[1]
    threading.Thread(target=other.serve_forever, daemon=True).start()
    print("serving /start on 127.0.0.1:%d" % site.server_address[1], flush=True)
    try:
        site.serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)


if __name__ == "__main__":
    main()
