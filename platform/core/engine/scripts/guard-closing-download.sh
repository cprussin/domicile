#!/usr/bin/env bash
# A page that starts a download and closes itself, as an export button's popup
# does, keeps its file.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-closing-download.sh /build/chromium/src
#
# Headless and software-composited like the other <webview> guards. It reads
# the shell's console lines and the browser's own from the engine's log.
#
# WHY THIS EXISTS. Every download asks where to go, and the shell draws the
# question in the page's window. A window that closed took it along a second
# later (DeskWindows::kLinger), which canceled the download. And a download
# whose page was gone before its file came asked nobody (Chrome's
# DownloadFilePicker cancels it).
#
# Two windows, one after the other. The first page's file comes at once and the
# page closes a second later; the shell holds the question for 4 s. The
# second's comes 3 s after its page closed. Asserted:
#
#   the shell page ran         or nothing was set up
#   the first download asked   the shell was asked where it goes
#   its window waited          still listed 4 s later, though its page closed
#   the file was saved         where the shell said, with its bytes
#   its window then closed     nothing keeps it once answered
#   the second closed          its window waits for nothing
#   the desktop was asked      the browser's log line. No picker answers: the
#                              guard runs no FileChooser portal
#
# HOW IT CAN FAIL. NEGATIVE=1 cancels the question instead: the window must
# still wait and then close, and no file may be saved.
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
  annotate "guard-closing-download: no path to chromium/src was given"
  exit 1
fi

# NEGATIVE=1 cancels the question. See the header.
NEGATIVE="${NEGATIVE:-0}"
MODE="saved"
[ "$NEGATIVE" = "1" ] && MODE="canceled"

OUT="${OUT:-out/Domicile}"
WHICH=""
[ "$NEGATIVE" = "1" ] && WHICH="-negative"
BROKER="${BROKER:-/tmp/domicile-closing-download$WHICH-broker}"
HOME_DIR="${HOME_DIR:-/tmp/domicile-closing-download$WHICH-home}"
PROFILE="${PROFILE:-/tmp/domicile-closing-download$WHICH-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-closing-download$WHICH-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-closing-download$WHICH-http.log}"
FOR_SECONDS="${FOR_SECONDS:-90}"
# Without a size the headless window's viewport is empty, so the <webview> is
# out of it and its page reads `hidden`.
WIDTH="${WIDTH:-1024}"
HEIGHT="${HEIGHT:-768}"
# How long the shell holds the question: longer than a closed window's page
# lives (DeskWindows::kLinger), which took the question with it.
HOLD_MS="${HOLD_MS:-4000}"

# TEXT is guard-closing-download-server.py's. PICK is where the shell saves it,
# under the home.
TEXT="a file whose page closed"
PICK="saved.txt"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
  rm -rf "$HOME_DIR"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-closing-download: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-closing-download: no python3, which serves the page"
  exit 77
}

fresh_broker
rm -rf "$PROFILE" "$HOME_DIR"; mkdir -p "$PROFILE" "$HOME_DIR"

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF -- "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. The page, on its own server like every <webview> guard's: `crux` reaches
#    no arbitrary host.
rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-closing-download-server.py" --port 0 >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-closing-download: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-closing-download: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}

# 2. The engine, with this guard's home. The address goes last: it is a URL,
#    whose `:` and `/` are encoded.
PAGE="http%3A%2F%2F127.0.0.1%3A$PORT%2Fpage"
rm -f "$ENGINE_LOG"
HOME="$HOME_DIR" "$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --window-size="$WIDTH,$HEIGHT" \
  --app="domicile://shell/?hold=$HOLD_MS&negative=$NEGATIVE&pick=$PICK&page=$PAGE" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-closing-download.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# 3. Wait for the second window to close, then for its file, which comes later
#    than that.
TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" "GUARD late-closed" "$ENGINE_LOG" ||
  echo "the second window never closed; the verdict below says what that means" >&2
sleep 6

saw() { # $1 pattern
  grep -qF "$1" "$ENGINE_LOG" && echo 1 || echo 0
}

SAVED=$([ "$(cat "$HOME_DIR/$PICK" 2>/dev/null)" = "$TEXT" ] && echo 1 || echo 0)
MEASURED="$MODE $(saw "GUARD shell-loaded") $(saw "GUARD asked") \
$(saw "GUARD waited listed=true") $SAVED $(saw 'GUARD closed"') \
$(saw "GUARD late-closed") \
$(saw "domicile: a download whose page closed asked the desktop's FileChooser portal")"
echo
echo "measured: $MEASURED"
echo "  (mode shell asked waited saved closed late-closed asked-the-desktop)"

# Which end to blame. `platform/core/engine/tests/test-closing-download-guard.sh`
# runs this block directly.
FAILURE=""
PASSED=""
case "$MEASURED" in
"saved 1 1 1 1 1 1 1")
  PASSED="a page that closed itself kept its window until the shell said \
where its download goes, the file was saved there and the window then closed; \
one whose file came later had the desktop asked"
  ;;
"canceled 1 1 1 0 1 1 1")
  PASSED="the control is sharp: the question was canceled, so the window \
closed and nothing was saved"
  ;;
"saved 0 "* | "canceled 0 "*)
  FAILURE="the shell page never ran, so nothing here was ever set up: the \
module did not load or threw, and the engine log has its console"
  ;;
"saved 1 0 "* | "canceled 1 0 "*)
  FAILURE="the first page's download never asked the shell: the page did not \
load or start it, or WebViewGuest::ChooseDownloadPath did not ask"
  ;;
"saved 1 1 0 "* | "canceled 1 1 0 "*)
  FAILURE="THE WINDOW CLOSED UNDER THE QUESTION: its page asked to close and \
the window left the list with where its download goes unanswered, which \
cancels the download (WebViewGuest::CloseContents)"
  ;;
"canceled 1 1 1 1 "*)
  FAILURE="THE CONTROL SAVED A FILE: the shell canceled and the download was \
saved where the claim's is, so the claim's file is not the shell's answer"
  ;;
"saved 1 1 1 0 "*)
  FAILURE="the shell answered and no file is where it said, with the site's \
bytes: the answer reached no download (DownloadPathChosen), or closing the \
window stopped it"
  ;;
*"ed 1 1 1 "[01]" 0 "*)
  FAILURE="THE WINDOW STAYED once the question was answered: its page is \
closed, and nothing closes the window (WebViewGuest::DownloadAnswered)"
  ;;
*"ed 1 1 1 "[01]" 1 0 "*)
  FAILURE="the second window never closed: its page closed with no question \
up, so nothing should keep it (WebViewGuest::CloseContents)"
  ;;
*"ed 1 1 1 "[01]" 1 1 0")
  FAILURE="A DOWNLOAD WHOSE PAGE CLOSED ASKED NOBODY: its file came after the \
window was gone, and Chrome's picker canceled it (patch 0484's \
ShowFilePickerWithUserTakeover, AskThePortalForDownloadPath)"
  ;;
*)
  FAILURE="there is no measurement here this guard can place ($MEASURED) -- \
the run did not get as far as reading"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-closing-download: $FAILURE" "$ENGINE_LOG"
echo "the shell's and the page's steps and the browser's, in order:" >&2
grep -E "GUARD |domicile: a (download|<webview>'s)" "$ENGINE_LOG" >&2
echo "what the server was asked for:" >&2
tail -20 "$HTTP_LOG" >&2
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
