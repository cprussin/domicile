#!/usr/bin/env python3
"""The pages guard-webview-changes-site.sh sends to another site and back.

- /first   once shown, opens /popup, which keeps this site's view in use.
- /popup   sends its opener to /second on the other site, and back to /home on
           this one once that page is hidden.
- /second  answers the popup with its visibility.
- /home    logs its visibility, now and whenever it changes.

127.0.0.1 and localhost are the two sites.
"""

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

FIRST = """
const go = () => {
  console.log("GUARD first");
  if (open("/popup") === null) console.log("GUARD blocked");
};
if (document.visibilityState === "visible") {
  go();
} else {
  document.addEventListener("visibilitychange", go, { once: true });
}
"""

POPUP = """
const other = `http://localhost:${location.port}`;
opener.location = `${other}/second`;
const asking = setInterval(() => opener.postMessage("shown?", other), 100);
addEventListener("message", ({ data }) => {
  if (data === "hidden") {
    clearInterval(asking);
    opener.location = "/home";
  }
});
"""

SECOND = """
addEventListener("message", ({ source, origin }) => {
  source.postMessage(document.visibilityState, origin);
});
"""

HOME = """
const say = () => console.log(`GUARD home ${document.visibilityState}`);
document.addEventListener("visibilitychange", say);
say();
"""

PAGES = {"/first": FIRST, "/popup": POPUP, "/second": SECOND, "/home": HOME}


class TwoSites(BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802 - the name is BaseHTTPRequestHandler's
        script = PAGES.get(self.path)
        if script is None:
            self.send_error(404)
            return
        body = f"<!doctype html><title>page</title><script>{script}</script>".encode()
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
    server = ThreadingHTTPServer(("127.0.0.1", parser.parse_args().port), TwoSites)
    print(f"serving two sites on 127.0.0.1:{server.server_address[1]}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
