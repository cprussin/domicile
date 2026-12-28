#!/usr/bin/env bash
# Listing an extension the user loaded turns it on.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-extension-listed.sh /build/chromium/src
#
# Headless and software-composited like the other <webview> guards. It reads
# the pages' console lines from the engine's log, so it needs no pixels and no
# client.
#
# WHY THIS EXISTS. An extension the user loads starts off in every browser
# profile, and one the config lists starts on. The config may list one the
# user loaded first, which is installed already, so nothing about an install
# turns it on (StartingSwitch, SwitchCause::kListed).
#
# The page, the fixture and the shell are `guard-extension-reload.sh`'s: the
# same page in profiles `default` and `work`, reloaded every second. The guard
# loads the fixture, reads several loads of both pages, and then has the
# stand-in compositor list the fixture's directory. Asserted:
#
#   the shell page ran           or nothing was set up
#   a window in each profile     as the shell's list says
#   off once loaded              neither page ran it before the list
#   on once listed               both did after
#
# HOW IT CAN FAIL. The pages before the list are the control, so the guard
# runs once.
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
  annotate "guard-extension-listed: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-extension-listed-broker}"
CONTROL="${CONTROL:-/tmp/domicile-extension-listed-control}"
COMMAND="${COMMAND:-/tmp/domicile-extension-listed-command}"
PROFILE="${PROFILE:-/tmp/domicile-extension-listed-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-extension-listed-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-extension-listed-socket.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-extension-listed-http.log}"
ANSWERS="${ANSWERS:-/tmp/domicile-extension-listed-answers.log}"
FOR_SECONDS="${FOR_SECONDS:-60}"
# How many times each page loads with the extension off before it is listed.
OFF_LOADS=3
WIDTH="${WIDTH:-1024}"
HEIGHT="${HEIGHT:-768}"

EXTENSION="$SCRIPTS/guard-extension-reload-extension"
# The stand-in lists the extension once this exists.
WORK="$(mktemp -d)"
EDITED="$WORK/edited"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  rm -f "$COMMAND"
  rm -rf "$WORK"
  remove_profile "$PROFILE"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-extension-listed: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-extension-listed: no python3, which serves the page and both sockets' other ends"
  exit 77
}

fresh_broker
rm -f "$CONTROL" "$COMMAND" "$ANSWERS"
rm -rf "$PROFILE"; mkdir -p "$PROFILE"

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF -- "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

TRIES=$((FOR_SECONDS * 4))
# How many times the page at $2 has loaded with edit $1, or `none`.
loads() {
  grep -cF -- "GUARD extension=$1 at=$2" "$ENGINE_LOG" 2>/dev/null
}
# Waits for each page to load $2 more times with edit $1.
wait_for_loads() {
  local host tries want
  for host in 127.0.0.1 localhost; do
    want=$(($(loads "$1" "$host") + $2))
    tries="$TRIES"
    until [ "$(loads "$1" "$host")" -ge "$want" ]; do
      tries=$((tries - 1))
      [ "$tries" -gt 0 ] || return 1
      sleep 0.25
    done
  done
}

# Sends `load_unpacked` for directory $1 to the engine's command socket, and
# keeps and prints its answer.
load() {
  python3 - "$COMMAND" "$1" <<'PY' 2>&1 | tee -a "$ANSWERS"
import json, socket, sys

line = json.dumps({"type": "load_unpacked", "version": 1, "directory": sys.argv[2]})
try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(10)
    connection.connect(sys.argv[1])
    connection.sendall((line + "\n").encode())
    print(connection.makefile().readline().strip())
except OSError as failure:
    print("no answer: %s" % failure)
PY
}

# 1. The page, on its own server like every <webview> guard's: `crux` reaches
#    no arbitrary host.
rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-extension-reload-server.py" --port 0 >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-extension-listed: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-extension-listed: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}

# 2. The compositor's end, with the profiles, no extensions, and the fixture
#    once the guard says.
PROFILES="{\"profiles\": [\
{\"id\": \"default\", \"name\": \"Default\", \"color\": \"#0d9488\", \
\"private\": false, \"extensions\": null}, \
{\"id\": \"work\", \"name\": \"Work\", \"color\": \"#d97706\", \
\"private\": false, \"extensions\": null}, \
{\"id\": \"private\", \"name\": \"Private\", \"color\": \"#a78bfa\", \
\"private\": true, \"extensions\": null}], \
\"default_profile\": \"default\", \"default_private_profile\": \"private\", \
\"sites\": {\"localhost\": \"work\"}}"
rm -f "$SOCKET_LOG"
python3 "$SCRIPTS/guard-extension-installer-compositor.py" \
  --socket "$CONTROL" --browser-profiles "$PROFILES" \
  --list-once "$EDITED" "$EXTENSION" >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-extension-listed: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 3. The engine. The addresses are URLs, whose own `?` and `&` an encoded `:`
#    and `/` keep out of the shell's.
FIRST="http%3A%2F%2F127.0.0.1%3A$PORT%2Fpage"
SECOND="http%3A%2F%2Flocalhost%3A$PORT%2Fpage"
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --host-resolver-rules="MAP localhost 127.0.0.1" \
  --window-size="$WIDTH,$HEIGHT" \
  --app="domicile://shell/?first=$FIRST&second=$SECOND" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-extension-reload.js" \
  --domicile-control-socket="$CONTROL" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# 4. The load, then the list, once the pages have loaded without it. The log's
#    lines up to LISTED_AT are from before the list.
LISTED_AT=""
if wait_for_loads none 1; then
  load "$EXTENSION"
  if wait_for_loads none "$OFF_LOADS"; then
    LISTED_AT="$(wc -l <"$ENGINE_LOG")"
    touch "$EDITED"
    wait_for_loads first 1
  fi
fi

# Whether the shell ran, the profiles its windows are in, and, for each host,
# whether its page ran the extension before the list and after it.
READ="$(awk -v listed_at="$LISTED_AT" '
  { listed = listed_at != "" && NR > listed_at + 0 }
  /GUARD shell-loaded/ { shell = 1 }
  match($0, /GUARD profile=[a-z0-9-]*/) {
    profiles[substr($0, RSTART + 14, RLENGTH - 14)] = 1
  }
  /GUARD extension=first at=127.0.0.1/ { ran[listed, "default"] = 1 }
  /GUARD extension=first at=localhost/ { ran[listed, "work"] = 1 }
  END {
    printf "%d %d%d %d%d %d%d\n", shell, ("default" in profiles),
      ("work" in profiles), ran[0, "default"], ran[0, "work"],
      ran[1, "default"], ran[1, "work"]
  }' "$ENGINE_LOG" 2>/dev/null)"
LOADED="$(grep -cF '"loaded_unpacked"' "$ANSWERS" 2>/dev/null)"
SENT="$(grep -cF 'sent the edited extensions' "$SOCKET_LOG" 2>/dev/null)"

MEASURED="$READ ${LOADED:-0} ${SENT:-0}"
echo
echo "measured: $MEASURED"
echo "  (shell windows-in-default-and-work ran-before-the-list ran-after-it load-answered list-sent)"

# Which end to blame. `platform/core/engine/tests/test-extension-listed-guard.sh`
# runs the reading and this block directly.
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 11 00 11 1 1")
  PASSED="an extension the user loaded was off in both browser profiles, and \
on in both once the config listed it"
  ;;
"0 "*)
  FAILURE="the shell page never ran, so nothing here was set up: the module \
did not load, or it threw, and the engine log has its console"
  ;;
"1 00 "* | "1 01 "* | "1 10 "*)
  FAILURE="there was no window in each profile, so no two profiles to read: \
openBrowserWindow opened no window, or routing did not put localhost in work \
(ProfileForUrl)"
  ;;
"1 11 "*" 0 "?)
  FAILURE="the engine did not load the extension, so there was nothing to \
list. Its answer is below"
  ;;
"1 11 01 "* | "1 11 10 "* | "1 11 11 "*)
  FAILURE="the extension ran before the config listed it, so the list turned \
nothing on: one the user loads starts off everywhere"
  ;;
"1 11 "*" 0")
  FAILURE="the list was never sent again: the pages did not keep loading, or \
the stand-in lost its channel"
  ;;
"1 11 00 00 "*)
  FAILURE="LISTING IT LEFT IT OFF: neither profile switched on an extension \
it had when the config came to list it (StartingSwitch)"
  ;;
"1 11 00 "*)
  FAILURE="LISTING IT LEFT IT OFF IN ONE PROFILE: each reconciles the list for \
itself (BrowserProfileRegistry::InstallExtensions)"
  ;;
*)
  FAILURE="there is no measurement here this guard can place ($MEASURED): the \
run did not get as far as reading"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-extension-listed: $FAILURE" "$ENGINE_LOG"
echo "the engine answered load_unpacked:" >&2
cat "$ANSWERS" >&2
echo "the compositor stand-in said:" >&2
tail -20 "$SOCKET_LOG" >&2
echo "the pages' and the extension's lines, in order:" >&2
grep -E "GUARD |domicile: .*extension" "$ENGINE_LOG" | tail -40 >&2
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
