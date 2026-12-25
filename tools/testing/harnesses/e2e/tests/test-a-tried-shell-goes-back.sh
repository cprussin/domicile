#!/usr/bin/env bash
# Checks a desktop serves a shell the user tries until they keep it or go back,
# via `domicile try-shell`, `keep-shell` and `leave-shell`, the card over the
# shell, a crash of the engine or the compositor, and a new start.
#
#   tools/testing/harnesses/e2e/tests/test-a-tried-shell-goes-back.sh
#
# `tests/trial.rs` and `tests/kept_shell.rs` in domicile-launch cover the rules.
# This covers the wiring: which shell the engine is told to serve, and which one
# the next start runs. The engine and the compositor are small Python stubs of
# their sockets.
set -u

ROOT="$(cd "$(dirname "$0")/../../../../.." && pwd)"
TARGET="${CARGO_TARGET_DIR:-$ROOT/target}"

command -v cargo >/dev/null 2>&1 || { echo "SKIP: no cargo"; exit 77; }
command -v python3 >/dev/null 2>&1 || {
  echo "SKIP: no python3, which is what binds the engine's command socket here"
  exit 77
}

echo "== building domicile =="
( cd "$ROOT" && cargo build -q -p domicile-launch --bins ) || {
  echo "FAIL: domicile would not build"; exit 1; }
DOMICILE="$TARGET/debug/domicile"

WORK="$(mktemp -d)"
DESKTOP=""
stop() {
  [ -n "$DESKTOP" ] && { kill "$DESKTOP" 2>/dev/null; wait "$DESKTOP" 2>/dev/null; }
  DESKTOP=""
}
cleanup() {
  stop
  pkill -f "$WORK/engine/chrome" 2>/dev/null
  pkill -f "$WORK/domicile-compositor" 2>/dev/null
  rm -rf "$WORK"
}
trap cleanup EXIT INT TERM

# Never run, but must exist for the paths to resolve.
for shell in mine harbor slate; do
  mkdir -p "$WORK/$shell"
  : >"$WORK/$shell/shell.js"
done
mkdir -p "$WORK/config/domicile" "$WORK/runtime" "$WORK/engine" "$WORK/own-screen" \
  "$WORK/state/domicile"
echo "{\"shell\": \"$WORK/mine/shell.js\"}" >"$WORK/config/domicile/domicile.json"

# Stub engine: keeps the root of the shell it serves in $WORK/serving, and
# answers `show_trial_card` once $WORK/picked says what the user picked, or
# `hide_trial_card` comes. It refuses one shell once $WORK/refuses is there.
cat >"$WORK/engine/chrome" <<ENGINE
#!/usr/bin/env python3
import json, os, socket, sys, threading, time

switches = dict(arg.split("=", 1) for arg in sys.argv[1:] if "=" in arg)
# The newest card shown or hidden, by its revision.
newest = 0
showing = threading.Lock()

def serve(root):
    with open("$WORK/serving.next", "w") as saying:
        saying.write(root)
    os.rename("$WORK/serving.next", "$WORK/serving")

def card(revision, changes):
    if newest > revision:
        return "hidden"
    with open("$WORK/card.next", "w") as saying:
        json.dump(changes, saying)
    os.rename("$WORK/card.next", "$WORK/card")
    while newest <= revision and not os.path.exists("$WORK/picked"):
        time.sleep(0.02)
    os.remove("$WORK/card")
    if newest > revision:
        return "hidden"
    picked = open("$WORK/picked").read().strip()
    os.remove("$WORK/picked")
    return picked

def answer(connection):
    global newest
    asked = json.loads(connection.makefile("rb").readline())
    if asked["type"] == "load_shell" and os.path.exists("$WORK/refuses"):
        os.rename("$WORK/refuses", "$WORK/refused-one")
        reply = {"type": "refused", "why": "it is busy"}
    elif asked["type"] == "load_shell":
        serve(asked["root"])
        reply = {"type": "loaded"}
    elif asked["type"] == "show_trial_card":
        newest = max(newest, asked["revision"])
        with showing:
            picked, _, change = card(
                asked["revision"], asked["changes"]).partition(" ")
        reply = {"type": "trial_card", "picked": picked, "change": change or None}
    elif asked["type"] == "hide_trial_card":
        newest = max(newest, asked["revision"])
        reply = {"type": "set"}
    else:
        reply = {"type": "refused", "why": asked["type"]}
    connection.sendall((json.dumps(reply) + "\n").encode())
    connection.close()

serve(switches["--domicile-shell-root"])
listening = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
listening.bind(switches["--domicile-command-socket"])
listening.listen(4)
open(switches["--domicile-broker-socket"], "w").close()
while True:
    connection, _ = listening.accept()
    threading.Thread(target=answer, args=(connection,), daemon=True).start()
ENGINE

cat >"$WORK/domicile-compositor" <<COMPOSITOR
#!/usr/bin/env python3
import json, socket, sys

arguments = dict(zip(sys.argv[1::2], sys.argv[2::2]))
listening = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
listening.bind(arguments["--chrome-socket"])
listening.listen(4)
open(arguments["--session"], "w").close()
while True:
    connection, _ = listening.accept()
    line = connection.makefile("rb").readline()
    if line and json.loads(line)["type"] == "ask_to_run_shell":
        connection.sendall((json.dumps(
            {"type": "shell_settled", "answer": "declined"}) + "\n").encode())
    connection.close()
COMPOSITOR
chmod +x "$WORK/engine/chrome" "$WORK/domicile-compositor"

LOG="$WORK/desktop.log"
start() {
  : >"$LOG"
  rm -f "$WORK/serving" "$WORK/card" "$WORK/picked"
  env -u DOMICILE_PAGE OZONE=headless \
      HOME="$WORK" XDG_CONFIG_HOME="$WORK/config" XDG_STATE_HOME="$WORK/state" \
      XDG_RUNTIME_DIR="$WORK/runtime" \
      DOMICILE_ENGINE="$WORK/engine" \
      DOMICILE_COMPOSITOR="$WORK/domicile-compositor" \
      DOMICILE_OWN_SCREEN="$WORK/own-screen" \
      "$DOMICILE" "$@" >>"$LOG" 2>&1 &
  DESKTOP=$!
  until_true "the desktop comes up" grep -q "domicile is up" "$LOG"
  SOCK="$(sed -n 's/^domicile is up..*DOMICILE_SOCK=//p' "$LOG")"
}

# Waits up to 10 seconds for a command to succeed, and ends the check if it
# never does.
until_true() {
  local what="$1" waited=0
  shift
  until "$@" 2>/dev/null; do
    if [ "$waited" -ge 100 ]; then
      echo "FAIL: $what"
      sed 's/^/    /' "$LOG"
      exit 1
    fi
    sleep 0.1
    waited=$((waited + 1))
  done
}

serves() { [ "$(cat "$WORK/serving")" = "$WORK/$1" ]; }
no_card() { [ ! -e "$WORK/card" ]; }
card_says() { grep -qF "$1" "$WORK/card"; }
ask() { env DOMICILE_SOCK="$SOCK" "$DOMICILE" "$@"; }

echo "== a shell the user turns down is not tried =="
start
serves mine || { echo "FAIL: the desktop started on $(cat "$WORK/serving")"; exit 1; }
ask try-shell "$WORK/harbor/shell.js" >"$WORK/refused" 2>&1
STATUS=$?
[ "$STATUS" = 3 ] || {
  echo "FAIL: a shell the user turned down ended with status $STATUS"; exit 1; }
serves mine && no_card && grep -q "you kept your desktop" "$WORK/refused" || {
  echo "FAIL: $(cat "$WORK/refused")"; exit 1; }
echo "PASS: $(cat "$WORK/refused")"

echo "== one they agreed to is served, with a card over it =="
printf '{"shells":{"%s":{},"%s":{}}}' "$WORK/harbor/shell.js" "$WORK/slate/shell.js" >"$WORK/state/domicile/shell-answers.json"
SAID="$(ask try-shell "$WORK/harbor/shell.js")" || { echo "FAIL: $SAID"; exit 1; }
until_true "the engine serves the tried shell" serves harbor
until_true "the card is up" test -e "$WORK/card"
echo "PASS: $SAID"

echo "== picking the way back on the card goes back =="
echo back >"$WORK/picked"
until_true "the engine serves the first shell" serves mine
echo "PASS"

echo "== a program makes the changes asked for on the card =="
ask try-shell "$WORK/harbor/shell.js" >/dev/null
until_true "the card takes no changes" card_says null
mkfifo "$WORK/says"
ask take-changes <"$WORK/says" >"$WORK/asked" 2>&1 &
TAKER=$!
exec 9>"$WORK/says"
until_true "the card takes changes" card_says '"made": 0, "changing": false'
echo "change a bigger bar" >"$WORK/picked"
until_true "the program hears the change" grep -qF \
  '{"asked":"change","text":"a bigger bar"}' "$WORK/asked"
until_true "the card says it is being made" card_says '"changing": true'
ask try-shell "$WORK/harbor/shell.js" >/dev/null
echo '{"made":1}' >&9
until_true "the card says it was made" card_says '"made": 1, "changing": false'
ask leave-shell >/dev/null
until_true "the card is gone" no_card
wait "$TAKER" || { echo "FAIL: the program did not end well: $(cat "$WORK/asked")"; exit 1; }
exec 9>&-
echo "PASS: $(cat "$WORK/asked")"

echo "== leave-shell goes back too, and takes the card down =="
ask try-shell "$WORK/harbor/shell.js" >/dev/null
until_true "the card is up" test -e "$WORK/card"
ask try-shell "$WORK/slate/shell.js" >/dev/null
until_true "the engine serves the second tried shell" serves slate
SAID="$(ask leave-shell)"
until_true "the engine serves the first shell" serves mine
until_true "the card is gone" no_card
echo "PASS: $SAID"

echo "== an engine that dies during a trial starts on the shell before it =="
ask try-shell "$WORK/harbor/shell.js" >/dev/null
until_true "the card is up" test -e "$WORK/card"
rm "$WORK/card" "$WORK/serving"
pkill -KILL -f "$WORK/engine/chrome"
until_true "the new engine serves the first shell" serves mine
echo "PASS"

echo "== so does a desktop whose compositor dies during one =="
stop
start
ask try-shell "$WORK/harbor/shell.js" >/dev/null
until_true "the card is up" test -e "$WORK/card"
pkill -KILL -f "$WORK/domicile-compositor"
until_true "the engine serves the first shell" serves mine
until_true "the card is gone" no_card
echo "PASS"

echo "== the trial goes on when the shell before it does not load then =="
stop
start
ask try-shell "$WORK/harbor/shell.js" >/dev/null
until_true "the card is up" test -e "$WORK/card"
touch "$WORK/refuses"
pkill -KILL -f "$WORK/domicile-compositor"
until_true "the engine refuses the first shell" test -e "$WORK/refused-one"
until_true "the desktop says that it did not change" grep -q "it is busy" "$LOG"
until_true "the card is up" test -e "$WORK/card"
SAID="$(ask leave-shell 2>&1)" || { echo "FAIL: $SAID"; sed 's/^/    /' "$LOG"; exit 1; }
until_true "the engine serves the first shell" serves mine
until_true "the card is gone" no_card
echo "PASS: $SAID"

echo "== logging out during a trial goes back =="
stop
start
ask try-shell "$WORK/harbor/shell.js" >/dev/null
until_true "the engine serves the tried shell" serves harbor
stop
start
serves mine || { echo "FAIL: the next start is on $(cat "$WORK/serving")"; exit 1; }
echo "PASS"

echo "== a kept shell is what the next start runs =="
ask try-shell "$WORK/harbor/shell.js" >/dev/null
until_true "the card is up" test -e "$WORK/card"
echo keep >"$WORK/picked"
until_true "the shell is kept" test -e "$WORK/state/domicile/kept-shell.json"
stop
start
serves harbor || { echo "FAIL: the next start is on $(cat "$WORK/serving")"; exit 1; }
echo "PASS"

echo "== a shell named on a desktop inside another wins over the kept one =="
stop
start "$WORK/slate/shell.js"
serves slate || { echo "FAIL: it started on $(cat "$WORK/serving")"; exit 1; }
echo "PASS"

echo "== a kept shell that is gone leaves the config's =="
stop
mv "$WORK/harbor" "$WORK/moved"
start
serves mine || { echo "FAIL: it started on $(cat "$WORK/serving")"; exit 1; }
grep -q "the shell you kept" "$LOG" || { echo "FAIL: it does not say so"; exit 1; }
mv "$WORK/moved" "$WORK/harbor"
echo "PASS: $(grep -m1 "the shell you kept" "$LOG")"

echo "== leave-shell forgets a kept shell =="
stop
start
SAID="$(ask leave-shell)"
until_true "the engine serves the config's shell" serves mine
[ ! -e "$WORK/state/domicile/kept-shell.json" ] || {
  echo "FAIL: the kept shell is still on disk"; exit 1; }
echo "PASS: $SAID"
