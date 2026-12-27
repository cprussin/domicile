#!/usr/bin/env bash
# Whether pack_dictionaries.py fills the folder beside the engine: every
# dictionary of the checkout, packed so it unpacks to the same bytes, and
# nothing an earlier build left there. And whether it stops the build when
# Chromium names a dictionary the checkout doesn't have.
#
# Needs a `zstd`, as the build has Chromium's.
set -u

ENGINE="$(cd "$(dirname "$0")/.." && pwd)"
PACK="$ENGINE/src/chrome/browser/domicile/pack_dictionaries.py"
ZSTD="$(command -v zstd)" || { echo "no zstd on PATH" >&2; exit 1; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/checkout" "$WORK/out/dictionaries"
printf 'BDic, and English words' >"$WORK/checkout/en-US-10-2.bdic"
printf 'BDic, and made-up words' >"$WORK/checkout/xx-XX-3-0.bdic"
printf 'BDic, and Portuguese words' >"$WORK/checkout/pt-BR-3-0.bdic"
echo "not a dictionary" >"$WORK/checkout/README"
echo "an older checkout's" >"$WORK/out/dictionaries/en-US-10-1.bdic"

# Chromium's tables, cut to two languages.
cat >"$WORK/spellcheck_common.cc" <<'CC'
static constexpr LanguageRegion kSupportedSpellCheckerLanguages[] = {
    // clang-format off
    {"en", "en-US"},
    {"en-US", "en-US"},
    {"pt", "pt-BR"}, // based on kAliasMap
    // clang-format on
};
  static const char kDefaultVersionString[] = "-3-0";
  static constexpr LanguageVersion kSpecialVersionString[] = {
      // Aug 2026: Add a word.
      {"en-US", "-10-2"},
  };
CC

fails=0
expect() { # what, expected, got
  if [ "$2" = "$3" ]; then return; fi
  echo "    $1: expected \"$2\", got \"$3\""
  fails=$((fails + 1))
}

pack() { # checkout
  python3 "$PACK" "$ZSTD" "$WORK/spellcheck_common.cc" "$1" "$WORK/out/dictionaries" "$WORK/out/stamp" "$WORK/out/depfile" 2>&1
}

expect "packing says nothing" "" "$(pack "$WORK/checkout")"
expect "the folder has the checkout's dictionaries alone" \
  "en-US-10-2.bdic.zst pt-BR-3-0.bdic.zst xx-XX-3-0.bdic.zst" \
  "$(cd "$WORK/out/dictionaries" && echo *)"
expect "a dictionary unpacks to itself" "BDic, and English words" \
  "$("$ZSTD" -dcq "$WORK/out/dictionaries/en-US-10-2.bdic.zst")"
# The engine reserves this much before it unpacks.
expect "a dictionary says its unpacked size" "yes" \
  "$("$ZSTD" -lv "$WORK/out/dictionaries/en-US-10-2.bdic.zst" 2>&1 |
    grep -q 'Decompressed Size: 23 B' && echo yes || echo no)"
expect "a second build packs again" "" "$(pack "$WORK/checkout")"

expect "ninja hears which dictionaries were packed" \
  "$WORK/out/stamp: $WORK/checkout/en-US-10-2.bdic $WORK/checkout/pt-BR-3-0.bdic $WORK/checkout/xx-XX-3-0.bdic" \
  "$(cat "$WORK/out/depfile")"

# GN names the build's own tool by its bare name, from the build folder.
mkdir "$WORK/path"
printf '#!/bin/sh\nexit 1\n' >"$WORK/path/zstd"
chmod +x "$WORK/path/zstd"
ln -s "$ZSTD" "$WORK/out/zstd"
expect "the build's zstd packs, not the one on PATH" "" \
  "$(cd "$WORK/out" && PATH="$WORK/path:$PATH" python3 "$PACK" zstd \
    "$WORK/spellcheck_common.cc" "$WORK/checkout" dictionaries stamp depfile 2>&1)"

mv "$WORK/checkout/pt-BR-3-0.bdic" "$WORK/checkout/pt-BR-2-0.bdic"
expect "a dictionary Chromium names and the checkout lacks fails" \
  "$WORK/checkout has no pt-BR-3-0.bdic, which $WORK/spellcheck_common.cc names" \
  "$(pack "$WORK/checkout")"

echo "// rewritten" >"$WORK/spellcheck_common.cc"
expect "tables it can't read fail" \
  "no kSupportedSpellCheckerLanguages in $WORK/spellcheck_common.cc" \
  "$(pack "$WORK/checkout")"

if [ "$fails" -gt 0 ]; then
  echo "FAIL: $fails of the checks on the packed dictionaries failed"
  exit 1
fi
echo "ok: every spelling dictionary is packed beside the engine"
