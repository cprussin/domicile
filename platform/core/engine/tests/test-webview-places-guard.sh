#!/usr/bin/env bash
# Tests which results `guard-webview-places.sh` passes, with the guard's own
# verdict block.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-webview-places.sh"
BLOCK="$(awk '/^FAILURE=""$/,/^esac$/' "$GUARD")"
[ -n "$BLOCK" ] || {
  echo "no verdict block in $GUARD: its markers moved. Fix this test with it." >&2
  exit 1
}

FAILED=0
expect() { # $1 MEASURED, $2 what the verdict must contain
  local got
  got="$(
    MEASURED="$1"
    eval "$BLOCK"
    echo "${PASSED:+pass: $PASSED}${FAILURE:+fail: $FAILURE}"
  )"
  case "$got" in
  *"$2"*) printf '  ok    %s\n' "${1:-nothing}" ;;
  *)
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$1" "$2" "$got"
    FAILED=$((FAILED + 1))
    ;;
  esac
}

UP_TO="drawn=ok twice=ok live=ok apart=ok moved=ok swap=ok frame=ok end=ok"
expect "$UP_TO next=ok done" "pass: "
expect "$UP_TO next=ok done ended" "fail: the engine ended"
expect "$UP_TO next=#ff8800/#00ffff" "fail: the place didn't follow"
expect "drawn=ok twice=ok live=ok apart=ok moved=ok swap=ok frame=ok end=#00ff00/#00ffff" "fail: scrollPlace() went past"
expect "drawn=ok twice=ok live=ok apart=ok moved=ok swap=ok frame=#00ff00/#ffffff" "fail: the place left out"
expect "drawn=ok twice=ok live=ok apart=ok moved=ok swap=#ff00ff/#00ff00" "fail: swapPlace()"
expect "drawn=ok twice=ok live=ok apart=ok moved=#ff00ff/#ff00ff" "fail: scrollPlace() didn't"
expect "drawn=ok twice=ok live=ok apart=#ff00ff/#00ffff" "fail: the page's own"
expect "drawn=ok twice=ok live=#00ff00/#0000ff" "fail: the place stood still"
expect "drawn=ok twice=#00ff00/#ffffff" "fail: the <app> never"
expect "drawn=ok " "fail: openPlace()"
expect "drawn=#ffffff/#ffffff" "fail: the page was never"
expect "" "fail: the page was never"

[ "$FAILED" -eq 0 ] || {
  echo "$FAILED case(s) failed" >&2
  exit 1
}
echo "guard-webview-places's verdict holds"
