# The shell gallery's pictures: each shell with the same document, photo and
# web page open, dark and light.
#
# The version a maintainer read, never the newest: a new version shows with
# nobody reading it, and this runs the shell's code. One that doesn't load goes
# without pictures, and the rest are still taken.

GALLERY_MODES=(dark light)
declare -A GALLERY_TAKEN=()

gallery_pictures() { # package shell
  local name="${1#@}" mode
  name="gallery-${name/\//\~}"
  if ! "$DOMICILE_BIN" load-shell "$2"; then
    echo "::warning::$2 did not load, so the gallery has no pictures of it"
    return 0
  fi
  settle 5
  for mode in "${GALLERY_MODES[@]}"; do
    "$DOMICILE_BIN" theme "$mode"
    settle 3
    shot "$name-$mode"
    # A card is a third of a page wide, and a page shows many.
    ffmpeg -nostdin -loglevel error -y -i "$MEDIA/$name-$mode.png" \
      -vf scale=1280:-1:flags=lanczos "$SCENE_TMP/scaled.png"
    mv "$SCENE_TMP/scaled.png" "$MEDIA/$name-$mode.png"
    GALLERY_TAKEN["$mode"]="$(sha256sum "$MEDIA/$name-$mode.png" | cut -c1-16)"
  done
}

LISTINGS="${GALLERY_LISTINGS:-$ROOT/shells/gallery/shells.json}"

# Nobody is there to be asked whether to run them, so the desktop starts with a
# yes to each, and to nothing one asks for.
mkdir -p "$SCENE_TMP/state/domicile"
jq '{ shells: (map(select(.takenDown == null) | { key: "npm:\(.package)@\(.read)", value: {} }) | from_entries) }' \
  "$LISTINGS" >"$SCENE_TMP/state/domicile/shell-answers.json"

desktop @domicile-desktop/manganese
document
photo
"$DOMICILE_BIN" open https://en.wikipedia.org/wiki/Wayland
settle 10

# Ours is built with the site, which finds its pictures by their name.
gallery_pictures @domicile-desktop/manganese @domicile-desktop/manganese

pictures='{}'
listed="$(jq -r '.[] | select(.takenDown == null) | [.package, .read] | @tsv' \
  "$LISTINGS")"
# Read whole first: a command in the loop would take the rest from its stdin.
mapfile -t listed < <(printf '%s' "$listed")
for shell in "${listed[@]}"; do
  IFS=$'\t' read -r package version <<<"$shell"
  GALLERY_TAKEN=()
  gallery_pictures "$package" "npm:$package@$version"
  if [ ${#GALLERY_TAKEN[@]} -gt 0 ]; then
    pictures="$(jq --arg package "$package" --arg dark "${GALLERY_TAKEN[dark]}" \
      --arg light "${GALLERY_TAKEN[light]}" \
      '.[$package] = { dark: $dark, light: $light }' <<<"$pictures")"
  fi
done
echo "$pictures" >"$MEDIA/shell-gallery.json"
