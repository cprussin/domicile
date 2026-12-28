#!/usr/bin/env bash
# Checks what a native window drags can be dropped on a page.
#
# The control channel hands the drag to //chrome, which runs one of its own
# and then gives the window's <app> the release that ended it. An app module is
# told where the files are.
#
# Reads the source, not a Chromium tree, so it runs in the shell group.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
ENGINE="$ROOT/platform/core/engine"
DESK="$ENGINE/src/chrome/browser/domicile"
[ -d "$DESK" ] || { echo "no engine source at $DESK" >&2; exit 1; }

failed=0

check() {
  local name="$1" source="$2" pattern="$3" why="$4"
  # shellcheck disable=SC2254
  case "$source" in
    ($pattern) echo "  ok    $name" ;;
    (*)
      echo "  FAIL  $name"
      echo "    $why"
      failed=$((failed + 1)) ;;
  esac
}

check 'the desk listens for windows'\'' drags' \
  "$(cat "$DESK/domicile_desk.cc")" \
  '*StartWindowDrags();*' \
  'StartDesk never sets the sink, so the browser drops every window'\''s drag.'

check 'the window gets the release the drag took' \
  "$(cat "$DESK/domicile_window_drag.cc")" \
  '*StartDragAndDrop(*ReleaseTheButton(\*alive)*' \
  'Nothing tells the <app> the button came up, so the window'\''s drag never ends.'

check 'the window gets it once the pointer is no longer its own' \
  "$(cat "$ENGINE/src/third_party/blink/renderer/core/html/domicile/html_app_element.cc")" \
  '*kLostpointercapture*ForwardButton(client, app_id, {.code = code, .pressed = false})*' \
  'The release lands on the page, and the window'\''s drag goes on until the next press.'

check 'an app module is told where dropped files are' \
  "$(cat "$ENGINE/patches/"*.patch)" \
  '*+*domicile::MayKnowPaths(target)*' \
  'GiveDraggedFiles never names the files, so Files saves copies of their bytes.'

# A `--gtest_filter` matching nothing exits zero.
check 'the unit test filter runs WindowDragTest' \
  "$(cat "$ENGINE/scripts/unit-tests.sh")" \
  '*WindowDragTest.\**' \
  'scripts/unit-tests.sh never names WindowDragTest, so the suite does not run.'

[ "$failed" -eq 0 ] || { echo "$failed failed"; exit 1; }
echo "all ok"
