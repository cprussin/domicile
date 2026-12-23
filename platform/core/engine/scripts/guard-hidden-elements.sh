#!/usr/bin/env bash
# Checks that a part of a site hidden from a <webview> is gone from every page
# of that site, at once and from the first style of the next one, until it is
# shown again.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-hidden-elements.sh /build/chromium/src
#
# - The shell (guard-hidden-elements.js) opens a page in a and b, at
#   127.0.0.1, and in c, at localhost. The page's own style shows its
#   `.promo` with `!important`. Asserted at each step:
#
#     1  every page shows it: the control for the rest
#     2  hidden from a: a's and b's open pages lose it with no load, b lists
#        it by the name a gave it, and c's page, another site's, shows it
#     3  a's next page has it hidden when its first script reads it
#     4  a's window with ad blocking off shows it, and still lists it
#     5  shown from b: b's open page has it back with no load
#     6  hidden again, then shown from the command socket
#        (`set_site_privacy`'s `show`), as the Settings app does
#
# - A selector that does not parse, and one with a brace, throw.
# - The engine has no lists, so this is also the user's own hiding with no
#   blocker built (CosmeticFiltering).
# - Headless: the page reads its own computed style.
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
  annotate "guard-hidden-elements: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-hidden-elements-broker}"
COMMAND="${COMMAND:-/tmp/domicile-hidden-elements-command}"
PROFILE="${PROFILE:-/tmp/domicile-hidden-elements-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-hidden-elements-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-hidden-elements-http.log}"
WIDTH="${WIDTH:-1024}"
HEIGHT="${HEIGHT:-768}"
FOR_SECONDS="${FOR_SECONDS:-90}"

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
  annotate "guard-hidden-elements: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-hidden-elements: no python3, which serves the page and asks the command socket"
  exit 77
}

fresh_broker
rm -f "$COMMAND"
rm -rf "$PROFILE"; mkdir -p "$PROFILE"

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qE -- "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. The page.
rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-hidden-elements-page.py" --port 0 >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-hidden-elements: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-hidden-elements: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}

# 2. The engine, with this guard's shell.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --window-size="$WIDTH,$HEIGHT" \
  --app="domicile://shell/?page=http%3A%2F%2F127.0.0.1%3A$PORT%2Fpage" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-hidden-elements.js" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 --vmodule="domicile_ad_blocking=1,web_view_guest=1" \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" "GUARD hidden (waiting|failed)" "$ENGINE_LOG"

# 3. As the Settings app does: shows it from the command socket.
SHOWN="none"
if grep -q "GUARD hidden waiting" "$ENGINE_LOG" 2>/dev/null; then
  SHOWN="$(
    python3 - "$COMMAND" <<'PY'
import json, socket, sys

connection = socket.socket(socket.AF_UNIX)
connection.settimeout(30)
connection.connect(sys.argv[1])
asked = {
    "type": "set_site_privacy",
    "version": 1,
    "profile": "default",
    "site": "127.0.0.1",
    "show": [".promo"],
}
connection.sendall((json.dumps(asked) + "\n").encode())
answer = json.loads(connection.makefile().readline())
print(answer["type"])
if answer["type"] != "set":
    print(answer, file=sys.stderr)
PY
  )"
  wait_for_line 120 "GUARD hidden (step=6|failed)" "$ENGINE_LOG"
fi

# What the shell logged after `GUARD <line>`, to the end of its quotes.
said() { # $1 line
  grep -oE "GUARD $1 [^\"]*" "$ENGINE_LOG" 2>/dev/null | head -1 |
    sed "s/^GUARD $1 //"
}

SAW_SHELL="$(grep -qF "GUARD shell-loaded" "$ENGINE_LOG" && echo 1 || echo 0)"
FAILED_WHY="$(said "hidden failed")"
REFUSED="$(said refused)"
S1="$(said "hidden step=1")"
S2="$(said "hidden step=2")"
S3="$(said "hidden step=3")"
S4="$(said "hidden step=4")"
S5="$(said "hidden step=5")"
S6="$(said "hidden step=6")"

echo
echo "shell=$SAW_SHELL refused: $REFUSED"
echo "1: $S1"
echo "2: $S2"
echo "3: $S3"
echo "4: $S4"
echo "5: $S5"
echo "command socket: $SHOWN, 6: $S6"
echo

# The verdict. `platform/core/engine/tests/test-hidden-elements-guard.sh` runs this block.
FAILURE=""
PASSED=""
if [ "$SAW_SHELL" != "1" ]; then
  FAILURE="the shell page never ran: the harness did not load the module, or \
it threw"
elif [ -n "$FAILED_WHY" ]; then
  FAILURE="a step threw: $FAILED_WHY"
elif [ "$S1" != "a=shown b=shown c=shown" ]; then
  FAILURE="the pages did not show the element to begin with (${S1:-no page \
said}), so nothing here means anything: the harness, not the engine"
elif [ "$REFUSED" != "bad=SyntaxError brace=SyntaxError" ]; then
  FAILURE="hideElement took a selector it must refuse ($REFUSED): one that \
does not parse, or one with a brace, which the page's stylesheet leaves out"
elif [ -z "$S2" ]; then
  FAILURE="THE SITE'S OPEN PAGES KEPT IT: hideElement never reached the \
profile's prefs (WebViewGuest::HideElement), or CosmeticFiltering::SendOwn \
never sent the pages the change, or the page's own !important won over it"
elif [ "$S2" != "a=hidden b=hidden c=shown named=Subscribe listed=1" ]; then
  FAILURE="it was hidden, but not only on its site, or not listed as it was \
named ($S2): PrivacySiteOf, or hiddenElements() from SitePrivacyChanged"
elif [ "$S3" != "a=hidden" ]; then
  FAILURE="the site's next page had it for its first script (${S3:-no page \
said}): CosmeticFiltering::ReadyToCommitNavigation did not send it before the \
commit, or CosmeticFilters::DidCreateDocumentElement did not insert it"
elif [ "$S4" != "a=shown listed=1" ]; then
  FAILURE="with ad blocking off for its window the page did not show it, or \
the window stopped listing it ($S4): PagePrivacy::HiddenSelectorsFor"
elif [ "$S5" != "b=shown listed=0" ]; then
  FAILURE="showElement did not bring it back to the open page (${S5:-no page \
said}): ShowOnSite, or CosmeticFilters::InsertOwn kept the old stylesheet"
elif [ "$SHOWN" != "set" ] || [ "$S6" != "b=shown" ]; then
  FAILURE="set_site_privacy's \"show\" did not bring it back (answered \
$SHOWN, page ${S6:-silent}): SetDeskSitePrivacy in domicile_command_socket.cc"
else
  PASSED="hidden on its site alone, at once and from the next page's first \
style, and shown again from a window and from the command socket"
fi

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate "guard-hidden-elements: $FAILURE"
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
