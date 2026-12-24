#!/usr/bin/env python3
"""The page for guard-console-log.sh, which tries to log as the shell: with a
second line that has the engine's prefix, with a source of its own in the
message, and with scripts that name themselves the shell's."""

import http.server

PREFIX = "[1:1:0101/000000.000000:ERROR:DOMICILE_CONSOLE:1]"
SHELL = "domicile://shell/main.js"

# Built from pieces, so an error quoting the script is not one of its messages.
PAGE = f"""<!doctype html><title>page</title><script>
const say = (what) => "GUARD " + "page " + what;
console.log(say("lines") + '\\n{PREFIX} "' + say("forged") + '", source: {SHELL} (1)');
console.log(say("message") + '", source: {SHELL} (1)');
(0, eval)('console.log(say("named"))\\n//# sourceURL={SHELL}');
</script>
<script src='data:text/javascript,console.log(say("quoted"))//", source: {SHELL}'></script>
<script>console.log(say("done"));</script>"""


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = PAGE.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
print(f"serving the page on 127.0.0.1:{server.server_port}", flush=True)
server.serve_forever()
