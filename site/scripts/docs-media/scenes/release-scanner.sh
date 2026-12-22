# Release notes: the Scanner app finding a crooked letter on the glass. Its
# scanner is `fixtures/scanner`, which scans /tmp/domicile-flatbed/<dpi>.ppm.

SCANNER="$(nix build --impure --no-link --print-out-paths --expr \
  "((import $(nix eval --raw --inputs-from "$ROOT" nixpkgs#path) { }).callPackage $FIXTURES/scanner { }).out")"
PATH="$(nix build --inputs-from "$ROOT" --no-link --print-out-paths \
  'nixpkgs#poppler-utils^out' 'nixpkgs#imagemagick^out' | sed 's#$#/bin#' | paste -sd:):$PATH"
glass=/tmp/domicile-flatbed
mkdir -p "$glass"
# The driver alone in its directory: SANE loads drivers from this path, and
# nothing else should.
mkdir -p "$SCENE_TMP/sane/lib" "$SCENE_TMP/sane/config"
ln -s "$SCANNER/lib/sane/libsane-pnm.so.1" "$SCENE_TMP/sane/lib/"
echo pnm >"$SCENE_TMP/sane/config/dll.conf"
export SANE_CONFIG_DIR="$SCENE_TMP/sane/config" LD_LIBRARY_PATH="$SCENE_TMP/sane/lib"

# A letter a little crooked on a letter-size glass, at 300 dpi, then at the
# preview's.
# LibreOffice keeps its profile in the scene: it takes crux's user's home, which
# it can't write, when `HOME` doesn't exist yet.
soffice "-env:UserInstallation=file://$SCENE_TMP/letter-profile" \
  --headless --convert-to pdf --outdir "$SCENE_TMP" \
  "$FIXTURES/scanner/letter.html" >>"$SCENE_TMP/apps.log" 2>&1
pdftoppm -r 300 -singlefile "$SCENE_TMP/letter.pdf" "$SCENE_TMP/letter"
magick -size 2550x3508 'xc:#d8d8d6' \
  \( "$SCENE_TMP/letter.ppm" -resize 2400x -background '#d8d8d6' -rotate 1.2 \) \
  -geometry +50+40 -composite -depth 8 "$glass/300.ppm"
magick "$glass/300.ppm" -resize 25% "$glass/75.ppm"

desktop @domicile-desktop/manganese
"$DOMICILE_BIN" open --app domicile://scanner
scanner="$(window_titled Scanner)"
press "$scanner" button "Flatbed scanner"
press "$scanner" button Preview
settle 5
shot release-scanner
rm -r "$glass"
