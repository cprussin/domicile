#!/usr/bin/env bash
# Runs `guard-engine-flags.sh` over a stand-in engine that keeps its flags in
# the profile, and over ones that each get one thing wrong, and checks which
# end each failure blames.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-engine-flags.sh"
[ -f "$GUARD" ] || {
  echo "no guard at $GUARD" >&2
  exit 1
}

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

mkdir -p "$WORK/out"
cat >"$WORK/out/chrome" <<'ENGINE'
#!/usr/bin/env python3
import json, os, signal, socket, sys

given = dict(each[2:].partition("=")[::2] for each in sys.argv[1:])
broken = os.environ.get("BROKEN", "")
kept = os.path.join(given["user-data-dir"], "flags")
chosen = int(open(kept).read()) if os.path.exists(kept) else 0
left_out = "no-experiments" in given and broken != "never-left-out"
running = 0 if left_out else chosen

def flag(id, chosen, running, **more):
    return {"id": id, "chosen": chosen, "running": running, **more}

def answer(command):
    global chosen
    kind = command["type"]
    if kind == "engine_flags":
        lock = {"unavailable": {"reason": "protection", "detail": ""}}
        return {"type": kind, "left_out": left_out, "flags": [
            flag("overlay-scrollbars", chosen, running, on=running == 1),
            flag("site-isolation-trial-opt-out", 0, 0,
                 **({} if broken == "unlocked" else lock))]}
    if kind == "reset_engine_flags":
        chosen = chosen if broken == "never-reset" else 0
    elif command["flag"] != "overlay-scrollbars":
        return {"type": "set" if broken == "never-refuses" else "refused"}
    else:
        chosen = command["option"]
    if broken != "never-kept":
        with open(kept, "w") as file:
            file.write(str(chosen))
    return {"type": "set"}

signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
server = socket.socket(socket.AF_UNIX)
server.bind(given["domicile-command-socket"])
server.listen()
print('"GUARD brands Chromium"', file=sys.stderr, flush=True)
while True:
    peer, _ = server.accept()
    with peer:
        line = peer.makefile().readline()
        peer.sendall(json.dumps(answer(json.loads(line))).encode() + b"\n")
ENGINE
chmod +x "$WORK/out/chrome"

FAILED=0
# $1 what is broken, "" for nothing; $2 what the guard must say.
expect() {
  local said
  said="$(BROKEN="$1" OUT=out FOR_SECONDS=10 BROKER="$WORK/broker" \
    COMMAND="$WORK/command" PROFILE="$WORK/profile" LOGS="$WORK/logs" \
    bash "$GUARD" "$WORK" 2>&1)"
  case "$said" in
  *"$2"*) printf '  ok    %s\n' "${1:-a working engine passes}" ;;
  *)
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "${1:-a working engine}" "$2" "$said"
    FAILED=$((FAILED + 1))
    ;;
  esac
}

expect "" "PASS: a flag waits for the next start"
expect unlocked "is not locked (0 0 switch open in)"
expect never-refuses "did not refuse to set it (set)"
expect never-kept "did not take effect at the next start (0 0 off open in)"
expect never-left-out "did not leave overlay-scrollbars out"
expect never-reset "a reset did not put overlay-scrollbars back"

[ "$FAILED" -eq 0 ] || exit 1
echo "PASS: the guard passes a working engine and blames the end that is not"
