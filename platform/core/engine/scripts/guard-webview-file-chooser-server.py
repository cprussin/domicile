#!/usr/bin/env python3
"""Serves the pages for guard-webview-upload.sh, guard-webview-download.sh,
guard-webview-save-picker.sh, guard-webview-file-access.sh,
guard-webview-page-picker.sh and guard-agent-file-chooser.sh.

  /upload    a full-page `<input type="file">`. Logs `GUARD picked name=<name>
             text=<contents>` for a chosen file; reading the contents proves the
             renderer was granted it. Logs `GUARD picked-nothing` on cancel.

  /upload-folder
             /upload, asking for a folder.

  /upload-folder-framed
             /upload-folder from 127.0.0.1, filling a page from localhost: a
             frame of another site's.

  /download  a full-page link to /file with `download`.

  /file      a few bytes as an attachment named `guard-download.txt`, the
             name the shell must be offered.

  /save      a full-page button calling `showSaveFilePicker()` for
             `guard-save.txt` and writing to the result. Logs
             `GUARD saved name=<name>`, or `GUARD save-refused <error>`. It
             shows /picture.svg, for a page saved whole to have beside it.

  /edit      a full-page button. The first press calls `showOpenFilePicker()`
             with two kinds of file, one named, and logs `GUARD opened name=<name>`; the second writes to the
             file, which asks for permission to edit it. Logs
             `GUARD edited name=<name>`, or `GUARD edit-refused <error>`.

  /edit-posted
             /edit, as the answer to a form that posts itself as it loads. So
             reloading it asks whether to send the form again.

  /color     a full-page `<input type="color">` set to black, suggesting
             #1971c2 from a <datalist>. A press opens its picker. Its
             `input` handler removes it, as an inline editor that closes on
             input does, and a later task logs `GUARD color value=<value>`, so
             a renderer that died over the removal logs nothing.

Each page logs `GUARD <name>-loaded` and `GUARD guest-mousedown`, so a run can
tell that a click reached the guest. Requests are logged to stderr.
"""

import argparse
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

UPLOAD = "/upload"
UPLOAD_FOLDER = "/upload-folder"
UPLOAD_FOLDER_FRAMED = "/upload-folder-framed"
DOWNLOAD = "/download"
FILE = "/file"
SAVE = "/save"
EDIT = "/edit"
PICTURE = "/picture.svg"
EDIT_POSTED = "/edit-posted"
COLOR = "/color"

# guard-webview-download.sh checks both; keep them in sync.
FILE_NAME = "guard-download.txt"
FILE_TEXT = "a file the shell was asked where to put"

# One element fills the viewport, fixed-positioned so its box does not
# depend on fonts.
PAGE = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>%(which)s</title>
    <style>
      html, body { margin: 0; height: 100%%; }
      #target { display: block; position: fixed; inset: 0; width: 100%%;
                height: 100%%; background: #204060; }
    </style>
  </head>
  <body>
    %(target)s
    <script>
      const say = (what) => {
        console.log(`GUARD ${what}`);
      };
      addEventListener("mousedown", (event) => {
        say(`guest-mousedown x=${event.clientX} y=${event.clientY}`);
      });
      %(script)s
      say("%(which)s-loaded");
    </script>
  </body>
</html>
"""

UPLOAD_TARGET = '<input id="target" type="file" />'
UPLOAD_FOLDER_TARGET = '<input id="target" type="file" webkitdirectory />'
UPLOAD_SCRIPT = """
      const input = document.getElementById("target");
      input.addEventListener("change", () => {
        const [file] = input.files;
        file.text().then((text) => {
          say(`picked name=${file.name} text=${text}`);
        });
      });
      input.addEventListener("cancel", () => {
        say("picked-nothing");
      });
"""

DOWNLOAD_TARGET = '<a id="target" href="%s" download>download</a>' % FILE

# guard-webview-save-picker.sh checks both; keep them in sync.
SAVE_NAME = "guard-save.txt"
SAVE_TEXT = "a file a page saved where the shell said"

SAVE_TARGET = '<button id="target">save</button><img alt="" src="/picture.svg" />'
SAVE_SCRIPT = """
      document.getElementById("target").addEventListener("click", () => {
        showSaveFilePicker({ suggestedName: "%s" }).then(
          async (handle) => {
            const writable = await handle.createWritable();
            await writable.write("%s");
            await writable.close();
            say(`saved name=${handle.name}`);
          },
          (error) => {
            say(`save-refused ${error.name}`);
          },
        );
      });
""" % (SAVE_NAME, SAVE_TEXT)

# guard-webview-file-access.sh checks it; keep them in sync.
EDIT_TEXT = "a file a page edited once the shell allowed it"

POST_PAGE = """<!doctype html>
<form method="post"></form>
<script>
  document.forms[0].submit();
</script>
"""

EDIT_TARGET = '<button id="target">edit</button>'
EDIT_SCRIPT = """
      // Two presses, because each asks for a user gesture of its own.
      let opened;
      document.getElementById("target").addEventListener("click", () => {
        if (opened === undefined) {
          showOpenFilePicker({
            types: [
              { description: "Notes", accept: { "text/plain": [".txt"] } },
              { accept: { "text/x-guard": [".Guard"] } },
            ],
          }).then(
            ([handle]) => {
              opened = handle;
              say(`opened name=${handle.name}`);
            },
            (error) => {
              say(`open-refused ${error.name}`);
            },
          );
        } else {
          opened.createWritable().then(
            async (writable) => {
              await writable.write("%s");
              await writable.close();
              say(`edited name=${opened.name}`);
            },
            (error) => {
              say(`edit-refused ${error.name}`);
            },
          );
        }
      });
""" % EDIT_TEXT


COLOR_TARGET = (
    '<input id="target" type="color" value="#000000" list="suggested" />'
    '<datalist id="suggested"><option value="#1971c2"></option></datalist>'
)
COLOR_SCRIPT = """
      const color = document.getElementById("target");
      color.addEventListener("input", () => {
        color.remove();
        setTimeout(() => {
          say(`color value=${color.value}`);
        }, 0);
      });
"""


class PagesToPickFor(BaseHTTPRequestHandler):
    """Serves the paths above; anything else is a 404."""

    def do_POST(self):  # noqa: N802 - the name is BaseHTTPRequestHandler's
        self.rfile.read(int(self.headers.get("Content-Length", "0")))
        if self.path == EDIT_POSTED:
            self.answer_edit()
        else:
            self.send_error(404, "this server takes posts at %s only" % EDIT_POSTED)

    def do_GET(self):  # noqa: N802 - the name is BaseHTTPRequestHandler's
        if self.path == UPLOAD:
            self.answer(
                "text/html; charset=utf-8",
                PAGE % {"which": "upload", "target": UPLOAD_TARGET, "script": UPLOAD_SCRIPT},
            )
        elif self.path == UPLOAD_FOLDER:
            self.answer(
                "text/html; charset=utf-8",
                PAGE
                % {
                    "which": "upload",
                    "target": UPLOAD_FOLDER_TARGET,
                    "script": UPLOAD_SCRIPT,
                },
            )
        elif self.path == UPLOAD_FOLDER_FRAMED:
            self.answer(
                "text/html; charset=utf-8",
                PAGE
                % {
                    "which": "framed",
                    "target": '<iframe id="target" style="border: 0" src="http://127.0.0.1:%d%s">'
                    "</iframe>" % (self.server.server_port, UPLOAD_FOLDER),
                    "script": "",
                },
            )
        elif self.path == DOWNLOAD:
            self.answer(
                "text/html; charset=utf-8",
                PAGE % {"which": "download", "target": DOWNLOAD_TARGET, "script": ""},
            )
        elif self.path == SAVE:
            self.answer(
                "text/html; charset=utf-8",
                PAGE % {"which": "save", "target": SAVE_TARGET, "script": SAVE_SCRIPT},
            )
        elif self.path == PICTURE:
            self.answer("image/svg+xml", '<svg xmlns="http://www.w3.org/2000/svg" />')
        elif self.path == EDIT:
            self.answer_edit()
        elif self.path == EDIT_POSTED:
            self.answer("text/html; charset=utf-8", POST_PAGE)
        elif self.path == COLOR:
            self.answer(
                "text/html; charset=utf-8",
                PAGE % {"which": "color", "target": COLOR_TARGET, "script": COLOR_SCRIPT},
            )
        elif self.path == FILE:
            self.answer(
                "text/plain; charset=utf-8",
                FILE_TEXT,
                disposition='attachment; filename="%s"' % FILE_NAME,
            )
        else:
            self.send_error(404, "this server has no such page")

    def answer_edit(self):
        self.answer(
            "text/html; charset=utf-8",
            PAGE % {"which": "edit", "target": EDIT_TARGET, "script": EDIT_SCRIPT},
        )

    def answer(self, content_type, body, disposition=None):
        encoded = body.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(encoded)))
        if disposition is not None:
            self.send_header("Content-Disposition", disposition)
        # So one run is not served from another's HTTP cache.
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(encoded)

    def log_message(self, fmt, *args):
        # Logged so the guard can see whether /file was requested.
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

    # Loopback only: nothing off this machine should reach a test fixture.
    server = ThreadingHTTPServer(("127.0.0.1", arguments.port), PagesToPickFor)
    print("serving %s on 127.0.0.1:%d" % (UPLOAD, server.server_address[1]), flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
