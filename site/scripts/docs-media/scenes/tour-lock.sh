# The manganese tour's lock screen.

desktop @domicile-desktop/manganese
game
# Long enough for the race to start.
settle 10
"$DOMICILE_BIN" send-shell lock
settle 3
# A desk that cannot check a password doesn't lock, and would be captured
# unlocked.
if "$DOMICILE_BIN" screenshot "$SCENE_TMP/unlocked.png" 2>/dev/null; then
  echo "the desktop did not lock" >&2
  exit 1
fi
# From the nested sway, since `domicile screenshot` refuses while locked.
grim -o HEADLESS-1 "$MEDIA/tour-lock.png"
echo "wrote docs/media/tour-lock.png"
