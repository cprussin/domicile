#!/usr/bin/env bash
# Checks that a shell finds, picks and outlines an element of a <webview>'s
# page, and that the page hears nothing of the mouse while it picks.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-webview-pick.sh /build/chromium/src
#
# - elementAt() over the page's one button names it, with selectors that each
#   match it alone; elementFor() finds it again, a point off the page finds
#   nothing, and one over a frame finds the frame and not what is in it.
# - While picking, a move and a press over the button reach the shell as
#   `domicile-pick-hover` and `domicile-pick`, and not the page.
# - outline() then says where the button is, and again once a click moves it.
# - Once picking has stopped, a press elsewhere reaches the page, so the
#   silence before it was not a dead mouse.
# - A history entry the page pushes at its own address fires no
#   `domicile-document-change`; a form it posts there fires one, which is how a
#   shell knows to drop what it picked.
# - Headless: boxes come from layout, not pixels.
# - Control (`NEGATIVE=1`): the shell never starts picking. The same press must
#   reach the page and pick nothing.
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
  annotate "guard-webview-pick: no path to chromium/src was given"
  exit 1
fi

NEGATIVE="${NEGATIVE:-0}"
PICK=1
[ "$NEGATIVE" = "1" ] && PICK=0

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-webview-pick-broker}"
PROFILE="${PROFILE:-/tmp/domicile-webview-pick-profile}"
WIDTH="${WIDTH:-1024}"
HEIGHT="${HEIGHT:-768}"
FOR_SECONDS="${FOR_SECONDS:-90}"

# The middle of the button guard-webview-guest-page.py serves at /pick, and a
# point with nothing on it.
BUTTON_X=90
BUTTON_Y=65
EMPTY_X=500
EMPTY_Y=400
# The middle of the submit button of the page's form.
SUBMIT_X=550
SUBMIT_Y=225

# A run and its control keep separate logs so a failure can compare them.
WHICH=""
[ "$NEGATIVE" = "1" ] && WHICH="-negative"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-webview-pick$WHICH-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-webview-pick$WHICH-http.log}"
MOUSE_LOG="${MOUSE_LOG:-/tmp/domicile-webview-pick$WHICH-mouse.log}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-webview-pick: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-webview-pick: no python3, and the page in the window and the mouse are both driven by one"
  exit 77
}

fresh_broker
rm -rf "$PROFILE"; mkdir -p "$PROFILE"

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. The page a browser window shows.
rm -f "$HTTP_LOG" "$MOUSE_LOG"
python3 "$SCRIPTS/guard-webview-guest-page.py" --port 0 >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-webview-pick: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-webview-pick: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}
SUBJECT="http://127.0.0.1:$PORT/pick"

# 2. The engine, showing the shell module as a domicile:// document.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?src=$SUBJECT&pick=$PICK" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-pick.js" \
  --remote-debugging-port=0 \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --window-size="$WIDTH,$HEIGHT" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" "GUARD shell-loaded" "$ENGINE_LOG" ||
  echo "the shell page never ran" >&2
DEBUG_PORT="$(devtools_port "$PROFILE" "$TRIES")" || {
  annotate_from "guard-webview-pick: the engine never said which debugging port it took" "$ENGINE_LOG"
  exit 1
}
wait_for_line "$TRIES" "GUARD ready" "$ENGINE_LOG" ||
  echo "the shell never found the button" >&2

# Hit testing uses submitted compositor frames, and the guest's first may lag
# its layout.
sleep 3

mouse() { # guard-webview-click-mouse.py's arguments
  python3 "$SCRIPTS/guard-webview-click-mouse.py" --port "$DEBUG_PORT" "$@" \
    >>"$MOUSE_LOG" 2>&1 ||
    echo "the mouse could not be driven; see $MOUSE_LOG" >&2
}

# 3. The mouse over the button, then a press on it.
mouse --move --x "$BUTTON_X" --y "$BUTTON_Y"
[ "$NEGATIVE" = "1" ] || wait_for_line 40 "GUARD hover tag=button" "$ENGINE_LOG" ||
  echo "the shell never heard the button hovered" >&2
mouse --x "$BUTTON_X" --y "$BUTTON_Y"
if [ "$NEGATIVE" = "1" ]; then
  wait_for_line 40 "GUARD guest-mousedown x=$BUTTON_X y=$BUTTON_Y trusted=true" "$ENGINE_LOG" ||
    echo "the page never heard the press" >&2
  # A pick would come from the same press, so give it time to.
  sleep 2
else
  wait_for_line 40 "GUARD outlined top=240" "$ENGINE_LOG" ||
    echo "the shell never heard the button move" >&2
  # 4. Picking has stopped: the page hears the mouse again.
  mouse --x "$EMPTY_X" --y "$EMPTY_Y"
  wait_for_line 40 "GUARD guest-mousedown x=$EMPTY_X" "$ENGINE_LOG" ||
    echo "the page never heard the press after picking" >&2
  # 5. That press pushed a history entry. Now a form posts to the same address.
  mouse --x "$SUBMIT_X" --y "$SUBMIT_Y"
  wait_for_line 40 "GUARD document " "$ENGINE_LOG" ||
    echo "the shell never heard of the new document" >&2
fi

saw() { # $1 pattern
  grep -qF "$1" "$ENGINE_LOG" && echo 1 || echo 0
}
read_line() { # $1 line
  grep -o "GUARD $1.*" "$ENGINE_LOG" | head -1 | sed 's/", source:.*//'
}

SAW_SHELL=$(saw "GUARD shell-loaded")
AT="$(read_line "at ")"
UNIQUE="$(read_line "unique ")"
SAW_SAME=$(saw "GUARD same=true")
SAW_OUTSIDE_NULL=$(saw "GUARD outside=null")
SAW_FRAME=$(saw "GUARD frame=iframe")
SAW_HOVER=$(saw "GUARD hover tag=button")
SAW_PICKED=$(saw "GUARD picked ")
SAW_PICKED_SAME=$(saw "GUARD picked same=true")
SAW_OUTLINED=$(saw "GUARD outlined top=40 matches=1 total=1")
SAW_MOVED=$(saw "GUARD outlined top=240 matches=1 total=1")
# The page's own word for what it heard of the mouse over the button.
PAGE_HEARD_BUTTON=0
[ "$(saw "GUARD guest-mousedown x=$BUTTON_X y=$BUTTON_Y trusted=true")" = "1" ] && PAGE_HEARD_BUTTON=1
[ "$(saw "GUARD guest-mousemove x=$BUTTON_X")" = "1" ] && PAGE_HEARD_BUTTON=1
PAGE_HEARD_AFTER=$(saw "GUARD guest-mousedown x=$EMPTY_X")
SAW_PUSHED=$(saw "GUARD guest-pushed")
SAW_POSTED=$(grep -qF '"POST /pick' "$HTTP_LOG" && echo 1 || echo 0)
DOCUMENTS=$(grep -cF "GUARD document " "$ENGINE_LOG")
SAME_ADDRESS=$(saw "GUARD document same-address=true")
WANT_AT="GUARD at tag=button role=button name=Buy box=40,40,100,50 ancestors=body,html"

echo
echo "shell=$SAW_SHELL at=[$AT]"
echo "selectors=[$UNIQUE] found again=$SAW_SAME nothing off the page=$SAW_OUTSIDE_NULL frame=$SAW_FRAME"
echo "hover=$SAW_HOVER picked=$SAW_PICKED same=$SAW_PICKED_SAME \
outlined=$SAW_OUTLINED moved=$SAW_MOVED"
echo "page heard the button's mouse=$PAGE_HEARD_BUTTON heard one after=$PAGE_HEARD_AFTER"
echo "pushed=$SAW_PUSHED posted=$SAW_POSTED documents=$DOCUMENTS \
same address=$SAME_ADDRESS"
read_line "failed "
echo

# The verdict. `platform/core/engine/tests/test-webview-pick-guard.sh` runs this block.
FAILURE=""
PASSED=""
UNIQUE_COUNTS="${UNIQUE#GUARD unique }"
UNIQUE_N="${UNIQUE_COUNTS%% *}"
if [ "$SAW_SHELL" != "1" ]; then
  FAILURE="the shell page never ran: the harness did not load the module, or \
it threw"
elif [ -z "$AT" ]; then
  FAILURE="elementAt() never found the button: PageElementsAgent (patch 0377 \
attaches it) never answered. The engine log has the shell's last reason"
elif [ "$AT" != "$WANT_AT" ]; then
  FAILURE="elementAt() answered [$AT] where the button is [$WANT_AT]: \
page_element_reader.cc read it wrong"
elif [ "$UNIQUE_COUNTS" = "n=0 of=0" ] ||
  [ "$UNIQUE_COUNTS" != "$UNIQUE_N of=${UNIQUE_N#n=}" ]; then
  FAILURE="[$UNIQUE] of the button's selectors match it alone: \
css_selectors.cc wrote one the page reads otherwise, or none"
elif [ "$SAW_SAME" != "1" ]; then
  FAILURE="elementFor() did not find the button by its ref"
elif [ "$SAW_OUTSIDE_NULL" != "1" ]; then
  FAILURE="elementAt() found something off the page"
elif [ "$SAW_FRAME" != "1" ]; then
  FAILURE="elementAt() over the page's frame did not find the frame: \
PageElementReader::At did not leave the frame's document"
elif [ "$NEGATIVE" = "1" ] && [ "$SAW_PICKED" = "1" ]; then
  FAILURE="a press picked an element with picking off"
elif [ "$NEGATIVE" = "1" ] && [ "$PAGE_HEARD_BUTTON" != "1" ]; then
  FAILURE="the page never heard the press with picking off: the harness's \
mouse reaches nothing, so the other run's silence proves nothing"
elif [ "$NEGATIVE" = "1" ]; then
  PASSED="with picking off the press reaches the page and picks nothing"
elif [ "$SAW_HOVER" != "1" ]; then
  FAILURE="no domicile-pick-hover named the button: PageElementPicker did not \
take the mouse, or its watch never answered"
elif [ "$SAW_PICKED_SAME" != "1" ]; then
  FAILURE="the press did not pick the button elementAt() found"
elif [ "$PAGE_HEARD_BUTTON" = "1" ]; then
  FAILURE="the page heard the mouse while the shell picked: \
PageElementPicker::HandleMouse let an event through"
elif [ "$SAW_OUTLINED" != "1" ]; then
  FAILURE="outline() never said where the button is"
elif [ "$SAW_MOVED" != "1" ]; then
  FAILURE="outline() never said the button moved: page_element_watch.cc did \
not look again once the page drew"
elif [ "$PAGE_HEARD_AFTER" != "1" ]; then
  FAILURE="the page heard no press after stopPicking(): the mouse was never \
given back"
elif [ "$SAW_PUSHED" != "1" ] || [ "$SAW_POSTED" != "1" ]; then
  FAILURE="the page never pushed a history entry or never posted its form: \
the harness gave the shell no new document to hear of"
elif [ "$DOCUMENTS" = "0" ]; then
  FAILURE="no domicile-document-change for a form posted to the page's own \
address: WebViewGuest::PrimaryPageChanged did not send DocumentChanged, or the \
element dropped it"
elif [ "$DOCUMENTS" != "1" ]; then
  FAILURE="$DOCUMENTS domicile-document-change events for one new document: a \
navigation within the document counted as one"
elif [ "$SAME_ADDRESS" != "1" ]; then
  FAILURE="the form's new document is at another address, so the harness never \
tested one at the same address"
else
  PASSED="the button is found, hovered, picked and outlined as it moves, the \
page hears the mouse only once picking stops, and a form posted to the page's \
own address is a new document"
fi

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate "guard-webview-pick: $FAILURE"
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
