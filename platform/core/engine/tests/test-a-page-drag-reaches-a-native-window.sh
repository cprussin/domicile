#!/usr/bin/env bash
# Checks an image dragged from a page onto a native window reaches it.
#
# The shell's page hears the drag over the window's <app>, but only its types.
# The series has the shell's delegate keep what the drag carries
# (`PageDragTest`), and the element sends each step.
#
# Reads the source, not a Chromium tree, so it runs in the shell group.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
ENGINE="$ROOT/platform/core/engine"
PATCHES="$ENGINE/patches"
[ -d "$PATCHES" ] || { echo "no patch series at $PATCHES" >&2; exit 1; }

failed=0

# Prints the lines the series adds to files matching $2.
added_in() {
  awk -v want="$2" '
    /^diff --git a\// { in_file = ($0 ~ want) }
    !in_file { next }
    /^\+\+\+ / { next }
    /^\+/ { print substr($0, 2) }
  ' "$1"/*.patch
}

check() {
  local name="$1" added="$2" pattern="$3" why="$4"
  # shellcheck disable=SC2254
  case "$added" in
    ($pattern) echo "  ok    $name" ;;
    (*)
      echo "  FAIL  $name"
      echo "    $why"
      failed=$((failed + 1)) ;;
  esac
}

check 'the browser keeps what a drag into the shell carries' \
  "$(added_in "$PATCHES" 'browser_web_contents_delegate[.]cc$')" \
  '*CarryPageDrag(domicile::ContentsOfDrop(data));*' \
  'CanDragEnter never keeps the drop data, so a native window is offered nothing.'

check 'chrome links it' \
  "$(added_in "$PATCHES" 'browser_web_contents_delegate/BUILD[.]gn$')" \
  '*//components/domicile:page_drag_drop_data*' \
  'BUILD.gn never depends on //components/domicile:page_drag_drop_data.'

check 'the <app> takes a drag over it' \
  "$(cat "$ENGINE/src/third_party/blink/renderer/core/html/domicile/html_app_element.cc")" \
  '*DynamicTo<DragEvent>(event)*AppDragPhase::kDrop*' \
  'HTMLAppElement never forwards a drag, so the page refuses it over a window.'

# A `--gtest_filter` matching nothing exits zero.
check 'the unit test filter runs PageDragTest' \
  "$(cat "$ENGINE/scripts/unit-tests.sh")" \
  '*PageDragTest.\**' \
  'scripts/unit-tests.sh never names PageDragTest, so the suite does not run.'

[ "$failed" -eq 0 ] || { echo "$failed failed"; exit 1; }
echo "all ok"
