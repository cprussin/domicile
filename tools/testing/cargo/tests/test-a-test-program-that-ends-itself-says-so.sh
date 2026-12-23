#!/usr/bin/env bash
# Checks that `rust-test.sh` ends with how a test program that exited itself
# ended, since the summary of a failed check shows its end.
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

FAILED=0
expect() { # what, want, got
  if [ "$3" = "$2" ]; then
    printf '  ok    %s\n' "$1"
  else
    printf '  FAIL  %s\n    wanted: %q  got: %q\n' "$1" "$2" "$3"
    FAILED=$((FAILED + 1))
  fi
}

# Stands in for `cargo`, printing as it does in color, and for the `cc` that
# shows the workspace can link.
mkdir "$WORK/bin"
printf '#!/usr/bin/env bash\nexit 0\n' >"$WORK/bin/cc"
cat >"$WORK/bin/cargo" <<'CARGO'
#!/usr/bin/env bash
running() { printf '\033[1m\033[92m     Running\033[0m tests/%s.rs (target/%s)\n' "$1" "$1"; }
running a
echo "said by a"
running b
for n in $(seq 1 60); do echo "said by b, line $n"; done
if [ "${ENDS_ITSELF:-}" = 1 ]; then
  echo "error: test failed, to rerun pass \`--test b\`" >&2
  echo "  process didn't exit successfully: \`target/b\` (exit status: 1)" >&2
fi
running c
for n in $(seq 1 150); do echo "said by c, line $n"; done
[ "${ENDS_ITSELF:-}" != 1 ]
CARGO
chmod +x "$WORK/bin/cc" "$WORK/bin/cargo"
export PATH="$WORK/bin:$PATH"

ENDS_ITSELF=1 bash "$ROOT/tests/rust-test.sh" >"$WORK/out" 2>&1
expect "the check fails" 1 "$?"
sed -n '/^== a test program ended itself ==$/,$p' "$WORK/out" >"$WORK/ended"
expect "it names the program first" yes \
  "$(sed -n 2p "$WORK/ended" | grep -qF 'tests/b.rs (target/b)' && echo yes)"
expect "then the last 40 lines of its output, and nothing after" \
  "$(printf 'said by b, line %s\n' $(seq 23 60)
     echo "error: test failed, to rerun pass \`--test b\`"
     echo "  process didn't exit successfully: \`target/b\` (exit status: 1)")" \
  "$(sed 1,2d "$WORK/ended")"

bash "$ROOT/tests/rust-test.sh" >"$WORK/out" 2>&1
expect "a run that passes passes" 0 "$?"
expect "and says nothing of the kind" "" "$(grep 'ended itself' "$WORK/out")"

[ "$FAILED" -eq 0 ] || exit 1
echo "all ok"
