#!/usr/bin/env bash
# The compositor hears which package the running shell is and what it lists: from
# the command line for the first shell, and from `load_shell` for one loaded over
# it. And the engine refuses the calls it answers itself, until the compositor
# says the user allowed them, on the one site they were allowed for. And a shell held to a list finds nothing another
# shell stored.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-shell-package.sh /build/chromium/src
#
# WHY THIS EXISTS. The compositor holds a page to the list in its `hello`, and
# the browser fills it in where a page's channel is bound, which no unit test
# reaches. See docs/SHELL-PERMISSIONS.md.
set -u

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=platform/core/engine/scripts/lib-annotate.sh
. "$SCRIPTS/lib-annotate.sh"
# shellcheck source=platform/core/engine/scripts/lib-profile.sh
. "$SCRIPTS/lib-profile.sh"
# shellcheck source=platform/core/engine/scripts/lib-broker.sh
. "$SCRIPTS/lib-broker.sh"

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-shell-package: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
# Not any other guard's paths: CI runs the guards in one job.
BROKER="${BROKER:-/tmp/domicile-shell-package-broker}"
CONTROL="${CONTROL:-/tmp/domicile-shell-package-control}"
COMMAND="${COMMAND:-/tmp/domicile-shell-package-command}"
PROFILE="${PROFILE:-/tmp/domicile-shell-package-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-shell-package-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-shell-package-socket.log}"
# The second shell's channel is told the user allowed it once this is there.
ALLOW="${ALLOW:-/tmp/domicile-shell-package-allow}"
FOR_SECONDS="${FOR_SECONDS:-60}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-shell-package: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-shell-package: no python3, and the compositor's end of the control socket is python"
  exit 77
}

fresh_broker
rm -f "$CONTROL" "$COMMAND" "$ALLOW"; rm -rf "$PROFILE"; mkdir -p "$PROFILE"

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF -- "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

rm -f "$SOCKET_LOG"
python3 - "$CONTROL" "$ALLOW" >"$SOCKET_LOG" 2>&1 <<'EOF' &
import json, os, socket, sys, threading, time

path, allow = sys.argv[1], sys.argv[2]


def permit(connection):
    while not os.path.exists(allow):
        time.sleep(0.25)
    line = {"type": "shell_permissions", "allowed": [], "sites": [
        {"site": "https://localhost"}]}
    connection.sendall((json.dumps(line) + "\n").encode())


def read(connection):
    for line in connection.makefile():
        said = json.loads(line)
        if said["type"] == "hello":
            shell = said.get("shell")
            print("hello %s" % json.dumps(shell, sort_keys=True), flush=True)
            connection.sendall(b'{"type":"welcome","protocol_version":1}\n')
            if shell is not None and shell["spec"] == "guard-second":
                threading.Thread(target=permit, args=(connection,), daemon=True).start()


listener = socket.socket(socket.AF_UNIX)
listener.bind(path)
listener.listen()
print("listening on %s" % path, flush=True)
while True:
    connection, _ = listener.accept()
    threading.Thread(target=read, args=(connection,), daemon=True).start()
EOF
STARTED+=($!)
wait_for_line 240 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-shell-package: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-shell-package.js" \
  --domicile-shell-package="guard-first" \
  --domicile-shell-name="First guard" \
  --domicile-shell-bundled \
  --domicile-shell-permissions="sound,keep-awake" \
  --domicile-control-socket="$CONTROL" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

TRIES=$((FOR_SECONDS * 4))

# Waits for the compositor to hear `$1`, or fails saying `$2`.
heard() {
  wait_for_line "$TRIES" "hello $1" "$SOCKET_LOG" || {
    annotate_from "guard-shell-package: $2" "$SOCKET_LOG"
    echo "guard-shell-package: $2; it heard:" >&2
    cat "$SOCKET_LOG" >&2
    echo "the engine said:" >&2
    tail -40 "$ENGINE_LOG" >&2
    exit 1
  }
}

heard '{"bundled": true, "name": "First guard", "permissions": ["sound", "keep-awake"], "spec": "guard-first"}' \
  "the compositor never heard which package the first shell is"

# What the page's console says, in the engine's log: call `$1`, refused with `$2`.
refused() {
  wait_for_line "$TRIES" "guard: $1 was refused: $2" "$ENGINE_LOG" || {
    annotate_from "guard-shell-package: a shell that may not was not refused $3" "$ENGINE_LOG"
    grep "guard: " "$ENGINE_LOG" >&2
    exit 1
  }
}

refused "fetch" "guard-first needs \"signed-in-pages\"" \
  "a request with the user's cookies"
refused "site" "The browser refused: the shell may not use the permission" \
  "the browser's windows"

# As `domicile load-shell` sends it. The user is asked for what this one lists.
ANSWER="$(python3 - "$COMMAND" "$SCRIPTS" <<'EOF' 2>&1
import json, socket, sys

path, root = sys.argv[1], sys.argv[2]
line = json.dumps({"type": "load_shell", "version": 1, "root": root,
                   "module": "guard-shell-package.js",
                   "package": {"spec": "guard-second", "name": "Second guard",
                               "permissions": [],
                               "sites": [{"site": "https://localhost",
                                          "permissions": ["signed-in-pages"]}]}})
try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(10)
    connection.connect(path)
    connection.sendall((line + "\n").encode())
    print(connection.makefile().readline().strip())
except OSError as failure:
    print("no answer: %s" % failure)
EOF
)"
echo "the engine answered: $ANSWER"

heard '{"name": "Second guard", "permissions": [], "sites": [{"site": "https://localhost"}], "spec": "guard-second"}' \
  "the compositor never heard which package the second shell is"

wait_for_line "$TRIES" 'source: domicile://shell-' "$ENGINE_LOG" || {
  annotate_from "guard-shell-package: the second shell has no origin of its own" "$ENGINE_LOG"
  grep "guard: " "$ENGINE_LOG" >&2
  exit 1
}
grep -q 'guard: found "a secret" stored' "$ENGINE_LOG" && {
  annotate_from "guard-shell-package: the second shell read what the first one stored" "$ENGINE_LOG"
  exit 1
}

refused "fetch" "guard-second has not been allowed \"signed-in-pages\" on https://localhost" \
  "a request with the user's cookies, before the user allowed one"

refused "other fetch" \
  "guard-second needs \"signed-in-pages\" on https://other.localhost" \
  "a request to a site it does not list"

# The request then fails for want of a server, and no longer for the shell.
touch "$ALLOW"
for _ in $(seq 1 "$TRIES"); do
  grep "guard: fetch was" "$ENGINE_LOG" | grep -qv "signed-in-pages" && {
    # The other request's answer, if it went out, comes about then too.
    sleep 1
    grep "guard: other fetch was" "$ENGINE_LOG" | grep -v "signed-in-pages" && {
      annotate_from "guard-shell-package: one site's yes let another through" "$ENGINE_LOG"
      exit 1
    }
    echo "PASS: the compositor hears which shell runs, and the engine holds it to its list and the user's answers, apart from what another stored"
    exit 0
  }
  sleep 0.25
done
annotate_from "guard-shell-package: the engine never took up what the user allowed" "$ENGINE_LOG"
grep "guard: " "$ENGINE_LOG" | tail -5 >&2
exit 1
