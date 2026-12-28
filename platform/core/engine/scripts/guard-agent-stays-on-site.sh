#!/usr/bin/env bash
# A page an agent drives with a `site` stays on that site: what its press sets
# off loads nothing from another and opens no window.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-agent-stays-on-site.sh /build/chromium/src
#
# The shell (guard-agent-input-keeps-focus.js) draws a browser window at a page
# (guard-agent-stays-on-site-server.py's /start) that is one large link, and
# the guard presses it with `devtools` on the engine's command socket, as
# `domicile mcp` does for an agent the user let reach only that window. The
# server logs each /landed, so a request that left is seen even when its page
# never shows.
#
#   held      a link, a form, a script a moment later, a redirect from the
#             site's own address and a link to a new window, each to another
#             origin: the press reaches the page and nothing lands
#   pdf       a link in a PDF, which Chrome's PDF viewer follows through
#             chrome.tabs rather than as the page: nothing lands
#   dialog    a page the user sent there asks with confirm(), and goes to the
#             other origin once the agent accepts: nothing lands
#   within    a link on the site lands
#   released  on a link that just held, the same press for an agent with no
#             `site`, one the user gave the whole desk, lands. This is the
#             control.
#   refused   Page.navigate to another origin with the site is refused, also as
#             an address that only seems to be on it, and so is every method
#             once the page is off the site
#
# The user's own press ends the hold too (WebViewGuest::NotePersonInput). It
# takes a real pointer, which this guard's engine has none of.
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
  annotate "guard-agent-stays-on-site: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
# Not any other guard's paths: CI runs the guards in one job.
BROKER="${BROKER:-/tmp/domicile-agent-stays-on-site-broker}"
COMMAND="${COMMAND:-/tmp/domicile-agent-stays-on-site-command}"
PROFILE="${PROFILE:-/tmp/domicile-agent-stays-on-site-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-agent-stays-on-site-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-agent-stays-on-site-http.log}"
FOR_SECONDS="${FOR_SECONDS:-90}"
# Not named `STRIP`: `nix develop .#full` exports STRIP=strip.
STRIP_HEIGHT="${STRIP_HEIGHT:-64}"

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
  annotate "guard-agent-stays-on-site: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-agent-stays-on-site: no python3, and the page and the agent are both driven by one"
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

# `devtools` for window $1, method $2, params $3, kept on site $4 when given.
devtools() {
  asked "{\"type\":\"devtools\",\"version\":1,\"window\":\"$1\",\"method\":\"$2\",\"params\":$3${4:+,\"site\":\"$4\"}}"
}

# Presses at ($2, $3) in window $1, kept on site $4 when given.
press() {
  for kind in mousePressed mouseReleased; do
    devtools "$1" Input.dispatchMouseEvent \
      "{\"type\":\"$kind\",\"x\":$2,\"y\":$3,\"button\":\"left\",\"buttons\":1,\"clickCount\":1}" "${4:-}"
  done
}

# 1. The two origins; `crux` cannot reach external hosts.
python3 "$SCRIPTS/guard-agent-stays-on-site-server.py" --port 0 \
  >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-agent-stays-on-site: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-agent-stays-on-site: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}
SITE="http://127.0.0.1:$PORT"

# 2. The engine.
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?strip=$STRIP_HEIGHT" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-agent-input-keeps-focus.js" \
  --domicile-command-socket="$COMMAND" \
  --host-resolver-rules="MAP localhost 127.0.0.1" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --window-size=800,600 \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

TRIES=$((FOR_SECONDS * 4))
for _ in $(seq 1 "$TRIES"); do
  grep -qF "GUARD shell-loaded" "$ENGINE_LOG" 2>/dev/null && [ -S "$COMMAND" ] && break
  sleep 0.25
done

# 3. A browser window on the site, as `domicile open` opens one.
OPENED="$(asked "{\"type\":\"open_url\",\"version\":1,\"url\":\"$SITE/start?go=first\"}")"
wait_for_line "$TRIES" "GUARD start go=first" "$ENGINE_LOG"
wait_for_line "$TRIES" "GUARD window id=" "$ENGINE_LOG"
WINDOW="$(sed -n 's/.*GUARD window id=\([^" ]*\).*/\1/p' "$ENGINE_LOG" | head -1)"

FAILURE=""
fail() {
  [ -n "$FAILURE" ] || FAILURE="$1"
}

# Shows the page whose link is `$1`, from the agent kept on the site.
show() {
  local sent
  sent="$(devtools "$WINDOW" Page.navigate "{\"url\":\"$SITE/start?go=$1\"}" "$SITE")"
  wait_for_line 80 "GUARD start go=$1" "$ENGINE_LOG" ||
    fail "the page for '$1' never loaded (Page.navigate answered ${sent:0:200})"
  # Hit testing uses submitted compositor frames, and the page's first frame
  # may lag its load.
  sleep 2
}

# Whether the page heard the press on link `$1`.
pressed() {
  wait_for_line 40 "GUARD pressed go=$1" "$ENGINE_LOG" ||
    fail "the press never reached the page for '$1', so what it sets off is untested"
}

# 4. Held: nothing lands on the other origin.
for go in link form script redirect window; do
  show "$go"
  press "$WINDOW" 200 200 "$SITE" >/dev/null
  pressed "$go"
  # Past the script's own delay, and long enough for a request to land.
  sleep 3
  if grep -qF "landed go=$go" "$HTTP_LOG"; then
    fail "THE AGENT LEFT THE SITE: its press on the '$go' page reached the other origin. See AgentSiteThrottle and WebViewGuest::KeepAgentOn"
  fi
done
grep -qF "canceled its page's navigation to" "$ENGINE_LOG" ||
  fail "the engine canceled no navigation, so something else stopped them"
grep -qF "its page opened no window at" "$ENGINE_LOG" ||
  fail "the engine kept no window shut, so something else did"

# The PDF. Its viewer says nothing once the page is laid out, and a press before
# then does nothing, so this presses until the viewer follows the link.
show pdf
for _ in $(seq 1 40); do
  press "$WINDOW" 200 200 "$SITE" >/dev/null
  wait_for_line 4 "an extension did not take its page to" "$ENGINE_LOG" && break
  grep -qF "landed go=pdf" "$HTTP_LOG" && break
done
if grep -qF "landed go=pdf" "$HTTP_LOG"; then
  fail "THE AGENT LEFT THE SITE: its press on a PDF's link reached the other origin. See WebViewGuest::NavigateForExtension"
elif ! grep -qF "an extension did not take its page to" "$ENGINE_LOG"; then
  fail "the PDF viewer never followed the link, so what a PDF's link does is untested"
fi

# The dialog. The page loads for an agent with no site, so only the answer keeps
# it on the site.
devtools "$WINDOW" Page.navigate "{\"url\":\"$SITE/start?go=dialog\"}" >/dev/null
wait_for_line 80 "GUARD start go=dialog" "$ENGINE_LOG" ||
  fail "the page for 'dialog' never loaded"
for _ in $(seq 1 40); do
  ANSWERED="$(devtools "$WINDOW" Domicile.answerDialog '{"accept":true}' "$SITE")"
  wait_for_line 1 "GUARD pressed go=dialog" "$ENGINE_LOG" && break
done
wait_for_line 1 "GUARD pressed go=dialog" "$ENGINE_LOG" ||
  fail "the page's confirm() was never answered (Domicile.answerDialog answered ${ANSWERED:0:200})"
sleep 2
if grep -qF "landed go=dialog" "$HTTP_LOG"; then
  fail "THE AGENT LEFT THE SITE: its answer to a dialog let the page go to the other origin"
fi

# The addresses Page.navigate may not go to. A browser reads `\` as `/`, so the
# second is on 127.0.0.2, which nothing serves.
show link
for address in "http://localhost:$PORT/landed?go=crafted" \
  "http://127.0.0.2\\\\@127.0.0.1:$PORT/landed?go=crafted"; do
  SENT="$(devtools "$WINDOW" Page.navigate "{\"url\":\"$address\"}" "$SITE")"
  case "$SENT" in
  *'"refused"'*"would take it off"*) ;;
  *) fail "THE AGENT LEFT THE SITE: Page.navigate to $address was answered ${SENT:0:200}" ;;
  esac
done

# 5. Within: a link on the site.
show within
press "$WINDOW" 200 200 "$SITE" >/dev/null
wait_for_line 80 "landed go=within" "$HTTP_LOG" ||
  fail "a link on the agent's own site did not load"

# 6. Released, and the control: the same press, first held and then for an
# agent with no site.
show released
press "$WINDOW" 200 200 "$SITE" >/dev/null
pressed released
sleep 2
if grep -qF "landed go=released" "$HTTP_LOG"; then
  fail "THE AGENT LEFT THE SITE: its press on the 'released' page reached the other origin"
fi
press "$WINDOW" 200 200 >/dev/null
wait_for_line 80 "landed go=released" "$HTTP_LOG" ||
  fail "the control failed: a press for an agent with no site did not follow the link, so one that stays proves nothing"

# 7. Refused: the page is on the other origin now.
wait_for_line 40 "GUARD landed go=released" "$ENGINE_LOG"
OFF="$(devtools "$WINDOW" Accessibility.getFullAXTree '{}' "$SITE")"
case "$OFF" in
*'"refused"'*"the site the user shared it on"*) ;;
*) fail "a method kept on the site was answered off it: ${OFF:0:200}" ;;
esac

echo "opened: $OPENED, window $WINDOW"
echo "off the site: ${OFF:0:200}"
grep -F "landed" "$HTTP_LOG"

if ! grep -qF "GUARD shell-loaded" "$ENGINE_LOG"; then
  FAILURE="the shell page never ran: the module did not load, or it threw"
elif [ -z "$WINDOW" ]; then
  FAILURE="no browser window opened (open_url answered $OPENED)"
fi

if [ -z "$FAILURE" ]; then
  echo "PASS: an agent kept on a site followed links there, and no link, form, script, redirect, new window, PDF, dialog or address took its page off it, and an agent with no site left"
  exit 0
fi
annotate_from "guard-agent-stays-on-site: $FAILURE" "$ENGINE_LOG"
echo "guard-agent-stays-on-site: $FAILURE" >&2
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
