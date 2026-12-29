#!/usr/bin/env bash
# An agent hears that its press opened a dialog, answers it, and presses what
# the shell draws behind something.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-agent-dialog.sh /build/chromium/src
#
# The shell (guard-agent-input-keeps-focus.js) draws a browser window whose
# page is guard-webview-dialog-server.py's: a button that calls `prompt()` under
# a plain half. The shell claims the dialog and never answers it. The guard
# presses as an agent does, with `devtools <window>` on the engine's command
# socket. It asserts:
#
#   heard       the press that opened the dialog is answered, not timed out
#   paused      a read of the page meanwhile is refused at once, for the dialog
#   described   Domicile.dialog answers its type, message and default text
#   answered    Domicile.answerDialog's text reaches the page, the shell's
#               dialog is withdrawn, and Domicile.dialog then answers none
#   pressed     Domicile.press presses the shell's button under its sheet, and
#               leaves the user's field, which nothing covers, to a press by
#               position
#
# Control: NEGATIVE=1 presses the plain half, which opens nothing. The page must
# still answer, and Domicile.dialog no dialog, so the positive run's readings
# are the dialog's doing.
#
# Headless, with no compositor or client.
set -u

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=platform/core/engine/scripts/lib-annotate.sh
. "$SCRIPTS/lib-annotate.sh"
# shellcheck source=platform/core/engine/scripts/lib-last-words.sh
. "$SCRIPTS/lib-last-words.sh"
# shellcheck source=platform/core/engine/scripts/lib-ports.sh
. "$SCRIPTS/lib-ports.sh"
# shellcheck source=platform/core/engine/scripts/lib-profile.sh
. "$SCRIPTS/lib-profile.sh"
# shellcheck source=platform/core/engine/scripts/lib-broker.sh
. "$SCRIPTS/lib-broker.sh"

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-agent-dialog: no path to chromium/src was given"
  exit 1
fi

# NEGATIVE=1 runs the control; see the header.
NEGATIVE="${NEGATIVE:-0}"
WHICH=""
[ "$NEGATIVE" = "1" ] && WHICH="-negative"

OUT="${OUT:-out/Domicile}"
# Not any other guard's paths: CI runs the guards in one job.
BROKER="${BROKER:-/tmp/domicile-agent-dialog$WHICH-broker}"
COMMAND="${COMMAND:-/tmp/domicile-agent-dialog$WHICH-command}"
PROFILE="${PROFILE:-/tmp/domicile-agent-dialog$WHICH-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-agent-dialog$WHICH-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-agent-dialog$WHICH-http.log}"
FOR_SECONDS="${FOR_SECONDS:-90}"
WIDTH="${WIDTH:-1024}"
HEIGHT="${HEIGHT:-768}"
# The strip over the window, in CSS pixels. Not named `STRIP`: `nix develop
# .#full` exports STRIP=strip.
STRIP_HEIGHT="${STRIP_HEIGHT:-64}"
# Where the press lands in the window's page: its button, or the plain half
# above it in the control.
PAGE_X=200
PAGE_Y=$(((HEIGHT - STRIP_HEIGHT) * 3 / 4))
[ "$NEGATIVE" = "1" ] && PAGE_Y=100

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
  rm -f "$COMMAND"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-agent-dialog: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-agent-dialog: no python3, and the page and the agent are both driven by one"
  exit 77
}

fresh_broker
rm -rf "$PROFILE"; mkdir -p "$PROFILE"
rm -f "$ENGINE_LOG" "$COMMAND" "$HTTP_LOG"

# Waits up to `$1` quarter-seconds for `$2` to appear in `$3`.
wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# Sends JSON line $1 to the engine's command socket, and prints its answer.
asked() {
  python3 - "$COMMAND" "$1" <<'PY' 2>&1
import socket, sys

path, line = sys.argv[1], sys.argv[2]
try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(15)
    connection.connect(path)
    connection.sendall((line + "\n").encode())
    print(connection.makefile().readline().strip())
except OSError as failure:
    print("no answer: %s" % failure)
PY
}

# `devtools` for window $1, method $2, params $3.
devtools() {
  asked "{\"type\":\"devtools\",\"version\":1,\"window\":\"$1\",\"method\":\"$2\",\"params\":$3}"
}

# 1. The browser window's page; `crux` cannot reach external hosts.
python3 "$SCRIPTS/guard-webview-dialog-server.py" --port 0 \
  >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-agent-dialog: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-agent-dialog: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}
PAGE="http://127.0.0.1:$PORT/page"

# 2. The engine.
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?strip=$STRIP_HEIGHT&covered" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-agent-input-keeps-focus.js" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --window-size="$WIDTH,$HEIGHT" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

TRIES=$((FOR_SECONDS * 4))
for _ in $(seq 1 "$TRIES"); do
  grep -qF "GUARD shell-loaded" "$ENGINE_LOG" 2>/dev/null && [ -S "$COMMAND" ] && break
  sleep 0.25
done

# 3. A browser window, as `domicile open` opens one.
OPENED="$(asked "{\"type\":\"open_url\",\"version\":1,\"url\":\"$PAGE\"}")"
wait_for_line "$TRIES" "GUARD page-loaded" "$ENGINE_LOG"
# The shell logs the window's id from its own renderer, so the line can come
# after the page's: wait for it too.
wait_for_line "$TRIES" "GUARD window id=" "$ENGINE_LOG"
WINDOW="$(sed -n 's/.*GUARD window id=\([^" ]*\).*/\1/p' "$ENGINE_LOG" | head -1)"
# Hit testing uses submitted compositor frames, and the page's first frame may
# lag its load.
sleep 3

# 4. The agent's press.
PRESSED=""
for kind in mousePressed mouseReleased; do
  PRESSED="$PRESSED$(devtools "$WINDOW" Input.dispatchMouseEvent \
    "{\"type\":\"$kind\",\"x\":$PAGE_X,\"y\":$PAGE_Y,\"button\":\"left\",\"buttons\":1,\"clickCount\":1}")"
done
wait_for_line 40 "GUARD page-mousedown" "$ENGINE_LOG"
[ "$NEGATIVE" = "1" ] || wait_for_line 40 "GUARD shell-shows-dialog" "$ENGINE_LOG"

# 5. A read of the page, then the dialog, its answer, and the dialog again.
READ="$(devtools "$WINDOW" Runtime.evaluate '{"expression":"6 * 7","returnByValue":true}')"
DIALOG="$(devtools "$WINDOW" Domicile.dialog '{}')"
ANSWERED="$(devtools "$WINDOW" Domicile.answerDialog '{"accept":true,"text":"Grace"}')"
[ "$NEGATIVE" = "1" ] || wait_for_line 40 "GUARD page-prompt value=" "$ENGINE_LOG"
AFTER="$(devtools "$WINDOW" Domicile.dialog '{}')"

# 6. The shell's button under its sheet, and its field, by their ids in its
# accessibility tree. Each at its middle, as `domicile mcp` presses.
TREE="$(devtools shell Accessibility.getFullAXTree '{}')"
node() { # $1 name
  printf '%s' "$TREE" | python3 -c '
import json, sys
nodes = json.load(sys.stdin)["result"]["nodes"]
print(next((node["backendDOMNodeId"] for node in nodes
            if node.get("name", {}).get("value") == sys.argv[1]), ""))' "$1"
}
press_in_shell() { # $1 name
  local id quad
  id="$(node "$1")"
  quad="$(devtools shell DOM.getContentQuads "{\"backendNodeId\":${id:-0}}" |
    python3 -c '
import json, sys
quad = json.load(sys.stdin)["result"]["quads"][0]
print(json.dumps({"backendNodeId": int(sys.argv[1]),
                  "x": sum(quad[::2]) / 4, "y": sum(quad[1::2]) / 4}))' "$id")"
  devtools shell Domicile.press "$quad"
}
COVERED="$(press_in_shell "behind the sheet")"
UNCOVERED="$(press_in_shell "the user's field")"
wait_for_line 20 "GUARD behind-pressed" "$ENGINE_LOG"

saw() { # $1 pattern
  grep -qF "$1" "$ENGINE_LOG" && echo 1 || echo 0
}
SAW_SHELL=$(saw "GUARD shell-loaded")
SAW_PAGE=$(saw "GUARD page-loaded")
SAW_PRESS=$(saw "GUARD page-mousedown")
SAW_DIALOG=$(saw "GUARD shell-shows-dialog type=prompt")
SAW_ANSWER=$(saw "GUARD page-prompt value=Grace")
SAW_WITHDRAWN=$(saw "GUARD shell-dialog-withdrawn")
SAW_BEHIND=$(saw "GUARD behind-pressed")
contains() { # $1 text, $2 pattern
  case "$1" in *"$2"*) echo 1 ;; *) echo 0 ;; esac
}
HEARD=$((1 - $(contains "$PRESSED" "did not answer")))
WAITS=$(contains "$READ" "the page waits on a dialog")
READS=$(contains "$READ" '"value":42')
DESCRIBED=$(($(contains "$DIALOG" '"type":"prompt"') *
  $(contains "$DIALOG" '"message":"Your name?"') *
  $(contains "$DIALOG" '"defaultValue":"Ada"')))
GONE=$((1 - $(contains "$AFTER" '"dialog"')))
PRESSED_COVERED=$(contains "$COVERED" '"pressed":true')
LEFT_UNCOVERED=$(contains "$UNCOVERED" '"pressed":false')

echo "opened: $OPENED, window $WINDOW"
echo "pressed: ${PRESSED:0:300}"
echo "read: ${READ:0:300}"
echo "dialog: ${DIALOG:0:300}"
echo "answered: ${ANSWERED:0:300}"
echo "after: ${AFTER:0:300}"
echo "covered: ${COVERED:0:300}"
echo "uncovered: ${UNCOVERED:0:300}"
echo "shell=$SAW_SHELL page=$SAW_PAGE press=$SAW_PRESS dialog=$SAW_DIALOG answer=$SAW_ANSWER withdrawn=$SAW_WITHDRAWN behind=$SAW_BEHIND"

FAILURE=""
PASSED=""
if [ "$SAW_SHELL" != "1" ]; then
  FAILURE="the shell page never ran: the module did not load, or it threw"
elif [ -z "$WINDOW" ] || [ "$SAW_PAGE" != "1" ]; then
  FAILURE="no browser window loaded the page (open_url answered $OPENED), so nothing was pressed"
elif [ "$SAW_PRESS" != "1" ]; then
  FAILURE="the press never reached the browser window's page, so no dialog could open"
elif [ "$NEGATIVE" = "1" ]; then
  if [ "$SAW_DIALOG" = "0" ] && [ "$READS" = "1" ] && [ "$(contains "$DIALOG" '"result":{}')" = "1" ]; then
    PASSED="the control is sharp: a press that opens nothing leaves the page answering, with no dialog"
  else
    FAILURE="a press that opens nothing left a dialog, or a page that does not answer (dialog=$SAW_DIALOG; the read answered ${READ:0:200}; Domicile.dialog answered ${DIALOG:0:200}), so the positive run proves nothing"
  fi
elif [ "$SAW_DIALOG" != "1" ]; then
  FAILURE="the press opened no dialog in the shell: see guard-webview-dialog.sh"
elif [ "$HEARD" != "1" ]; then
  FAILURE="the press that opened the dialog waited out its time: OneMethod::AnswerOnceDialogOpens did not answer it (${PRESSED:0:200})"
elif [ "$WAITS" != "1" ]; then
  FAILURE="a read of the paused page was not refused for its dialog (${READ:0:200})"
elif [ "$DESCRIBED" != "1" ]; then
  FAILURE="Domicile.dialog did not describe the prompt (${DIALOG:0:200})"
elif [ "$SAW_ANSWER" != "1" ]; then
  FAILURE="the agent's answer did not reach the page (Domicile.answerDialog answered ${ANSWERED:0:200})"
elif [ "$SAW_WITHDRAWN" != "1" ] || [ "$GONE" != "1" ]; then
  FAILURE="the dialog stayed once the agent answered it (withdrawn from the shell: $SAW_WITHDRAWN; Domicile.dialog answered ${AFTER:0:200})"
elif [ "$PRESSED_COVERED" != "1" ] || [ "$SAW_BEHIND" != "1" ]; then
  FAILURE="Domicile.press did not press the shell's button under its sheet (answered ${COVERED:0:200}; the button heard it: $SAW_BEHIND)"
elif [ "$LEFT_UNCOVERED" != "1" ]; then
  FAILURE="Domicile.press did not leave the user's field, which nothing covers, to a press by position (${UNCOVERED:0:200})"
else
  PASSED="an agent's press that opened a prompt was answered, the paused page said so, the agent's answer reached it and withdrew the shell's dialog, and the shell's button under its sheet was pressed"
fi

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi
annotate_from "guard-agent-dialog: $FAILURE" "$ENGINE_LOG"
echo "guard-agent-dialog: $FAILURE" >&2
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
