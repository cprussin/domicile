#!/usr/bin/env bash
# Checks that a shell allowed one website reads and uses that one alone.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-shell-sites.sh /build/chromium/src
#
# - The shell lists the site https://127.0.0.1, and no `signed-in-pages`. The same
#   server is another site as https://localhost.
# - `fetchWithCookies()` gets the site's page. It gets neither a redirect to the
#   other site, which is never asked for the page, nor a hash for it.
# - In a window on the site, the shell lists, counts and outlines the page's
#   button, not the one in a frame of the other site. find() counts nothing,
#   since that frame is searched too.
# - Once the window leaves for the other site, the shell lists, counts and
#   outlines nothing.
# - The unlimited shell of guard-webview-hint-targets.sh and
#   guard-webview-find.sh is the control: it reads such a frame.
set -u

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=platform/core/engine/scripts/lib-annotate.sh
. "$SCRIPTS/lib-annotate.sh"
# shellcheck source=platform/core/engine/scripts/lib-ports.sh
. "$SCRIPTS/lib-ports.sh"
# shellcheck source=platform/core/engine/scripts/lib-profile.sh
. "$SCRIPTS/lib-profile.sh"
# shellcheck source=platform/core/engine/scripts/lib-broker.sh
. "$SCRIPTS/lib-broker.sh"

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-shell-sites: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-shell-sites-broker}"
PROFILE="${PROFILE:-/tmp/domicile-shell-sites-profile}"
COMMAND="${COMMAND:-$PROFILE-command}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-shell-sites-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-shell-sites-http.log}"
FOR_SECONDS="${FOR_SECONDS:-90}"

CERTS="$(mktemp -d)"
STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
  rm -rf "$CERTS"
  rm -f "$COMMAND"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-shell-sites: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-shell-sites: no python3, and the site is served by one"
  exit 77
}
command -v openssl >/dev/null || {
  skip "guard-shell-sites: no openssl to make the site's certificate with"
  exit 77
}

fresh_broker
rm -f "$COMMAND" "$HTTP_LOG" "$ENGINE_LOG"
rm -rf "$PROFILE"; mkdir -p "$PROFILE"

TRIES=$((FOR_SECONDS * 4))
wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. The site, over https: only an https site can be listed.
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
  -addext subjectAltName=IP:127.0.0.1,DNS:localhost \
  -keyout "$CERTS/key.pem" -out "$CERTS/cert.pem" >"$CERTS/openssl.log" 2>&1 || {
  annotate_from "guard-shell-sites: openssl could not make a certificate" "$CERTS/openssl.log"
  exit 1
}
SPKI="$(openssl x509 -in "$CERTS/cert.pem" -pubkey -noout |
  openssl pkey -pubin -outform der |
  openssl dgst -sha256 -binary | base64)"
python3 "$SCRIPTS/guard-shell-sites-server.py" --port 0 \
  --cert "$CERTS/cert.pem" --key "$CERTS/key.pem" >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-shell-sites: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-shell-sites: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}
SITE="https://127.0.0.1:$PORT"

# 2. The engine. A shell that came with Domicile is asked about nothing, so it
# may do what it lists with no compositor to say so.
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --host-resolver-rules="MAP localhost 127.0.0.1" \
  --ignore-certificate-errors-spki-list="$SPKI" \
  --site-per-process \
  --app="domicile://shell/?page=$SITE/page" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-shell-sites.js" \
  --domicile-shell-package="guard-shell-sites" \
  --domicile-shell-bundled \
  --domicile-shell-permissions="browser" \
  --domicile-shell-sites="$SITE" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --window-size="1024,1400" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)
wait_for_line "$TRIES" "GUARD shell-loaded" "$ENGINE_LOG" ||
  echo "the shell page never ran" >&2

# 3. The window, opened as `domicile open` opens one.
OPENED="$(python3 - "$COMMAND" "$SITE/page" <<'PY' 2>&1
import json, socket, sys

try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(10)
    connection.connect(sys.argv[1])
    line = json.dumps({"type": "open_url", "version": 1, "url": sys.argv[2]})
    connection.sendall((line + "\n").encode())
    print(connection.makefile().readline().strip())
except OSError as failure:
    print("no answer: %s" % failure)
PY
)"
echo "opened: $OPENED"
wait_for_line "$TRIES" "GUARD done" "$ENGINE_LOG" ||
  echo "the shell never finished" >&2

# What the shell's line `GUARD $1 …` goes on to say, or nothing.
said() {
  grep -o "GUARD $1 .*" "$ENGINE_LOG" | head -1 |
    sed 's/", source:.*//' | cut -c"$((${#1} + 8))-"
}
FETCH="$(said fetch)"
AWAY="$(said away)"
HASHED="$(said hashed)"
TARGETS="$(said targets)"
COUNTED="$(said counted)"
FOUND="$(said found)"
OUTLINED="$(said outlined)"
LEFT_TARGETS="$(said "left targets")"
LEFT_COUNTED="$(said "left counted")"
LEFT_OUTLINED="$(said "left outlined")"
FOLLOWED=0
grep -qF "/landed" "$HTTP_LOG" && FOLLOWED=1

echo
echo "fetch=[$FETCH] away=[$AWAY] followed=[$FOLLOWED] hashed=[$HASHED]"
echo "targets=[$TARGETS] counted=[$COUNTED] found=[$FOUND] outlined=[$OUTLINED]"
echo "after leaving: targets=[$LEFT_TARGETS] counted=[$LEFT_COUNTED] outlined=[$LEFT_OUTLINED]"
echo

# The verdict. `platform/core/engine/tests/test-shell-sites-guard.sh` runs this block.
FAILURE=""
if [ "$FETCH" != "answered" ]; then
  FAILURE="the shell got [$FETCH] from the site it may use: the harness, or \
ShellRefusal in shell_package.cc"
elif [ "$AWAY" != "refused: redirected to ${SITE/127.0.0.1/localhost}, which the shell may not use as the user" ]; then
  FAILURE="a redirect to another site gave [$AWAY]: \
PendingFetch::Redirected in domicile_shell_fetch.cc let it through"
elif [ "$FOLLOWED" = "1" ]; then
  FAILURE="the other site was asked for what a redirect to it was refused"
elif [ "${HASHED#refused: guard-shell-sites needs }" = "$HASHED" ]; then
  FAILURE="a request hashed for another site gave [$HASHED]: \
PermissionRefusal in domicile_shell_fetch.cc let it through"
elif [ "$TARGETS" != "1" ]; then
  FAILURE="the shell lists [$TARGETS] of the window's controls, not its page's \
one: MayReadFrame in domicile_browser_windows.cc"
elif [ "$COUNTED" != "1" ]; then
  FAILURE="the shell counts [$COUNTED] buttons in the page, not one"
elif [ "$FOUND" != "0" ]; then
  FAILURE="find() counted [$FOUND] with a frame of another site in the page: \
MayReadEveryFrame in web_view_guest.cc"
elif [ "$OUTLINED" != "true" ]; then
  FAILURE="the shell outlined nothing in the page it may read"
elif [ "${LEFT_TARGETS#refused: }" = "$LEFT_TARGETS" ]; then
  FAILURE="the shell lists [$LEFT_TARGETS] of another site's controls"
elif [ "${LEFT_COUNTED#refused: }" = "$LEFT_COUNTED" ]; then
  FAILURE="the shell counts [$LEFT_COUNTED] of another site's buttons"
elif [ "$LEFT_OUTLINED" != "false" ]; then
  FAILURE="the shell outlines another site's page: StopFollowing in \
web_view_guest.cc was not called as the window left ($LEFT_OUTLINED)"
fi

if [ -n "$FAILURE" ]; then
  annotate_from "guard-shell-sites: $FAILURE" "$ENGINE_LOG"
  echo "guard-shell-sites: $FAILURE" >&2
  echo "the engine said:" >&2
  tail -40 "$ENGINE_LOG" >&2
  exit 1
fi
echo "PASS: a shell allowed one website reads and uses that one alone"
