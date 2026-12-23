#!/usr/bin/env bash
# The compositor hears what the running shell's package lists: from the command
# line for the first shell, and from `load_shell` for one loaded over it. And the
# engine refuses the calls it answers itself.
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
rm -f "$CONTROL" "$COMMAND"; rm -rf "$PROFILE"; mkdir -p "$PROFILE"

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF -- "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

rm -f "$SOCKET_LOG"
python3 - "$CONTROL" >"$SOCKET_LOG" 2>&1 <<'EOF' &
import json, socket, sys, threading

path = sys.argv[1]


def read(connection):
    for line in connection.makefile():
        said = json.loads(line)
        if said["type"] == "hello":
            print("hello %s" % json.dumps(said.get("shell"), sort_keys=True), flush=True)
            connection.sendall(b'{"type":"welcome","protocol_version":1}\n')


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

heard '{"permissions": ["sound", "keep-awake"], "spec": "guard-first"}' \
  "the compositor never heard what the first shell's package lists"

# What the page's console says, in the engine's log: call `$1`, refused with `$2`.
refused() {
  wait_for_line "$TRIES" "guard: $1 was refused: $2" "$ENGINE_LOG" || {
    annotate_from "guard-shell-package: a shell that lists neither was not refused $3" "$ENGINE_LOG"
    grep "guard: " "$ENGINE_LOG" >&2
    exit 1
  }
}

refused "fetch" "the shell's package.json lists no \"signed-in-pages\"" \
  "a request with the user's cookies"
refused "site" "The browser refused: the shell's package.json lists no permission" \
  "the browser's windows"

# As `domicile load-shell` sends it. An empty list allows nothing.
ANSWER="$(python3 - "$COMMAND" "$SCRIPTS" <<'EOF' 2>&1
import json, socket, sys

path, root = sys.argv[1], sys.argv[2]
line = json.dumps({"type": "load_shell", "version": 1, "root": root,
                   "module": "guard-shell-package.js",
                   "package": {"spec": "guard-second", "permissions": []}})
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

heard '{"permissions": [], "spec": "guard-second"}' \
  "the compositor never heard what the second shell's package lists"

echo "PASS: the compositor hears each shell's own list, and the engine holds it to that"
