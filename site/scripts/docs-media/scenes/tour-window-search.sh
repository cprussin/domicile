# The launcher page's open pages: `!t` lists the browser windows, over
# the last one.

desktop @domicile-desktop/manganese
for page in https://commons.wikimedia.org/wiki/Lisbon \
  https://github.com/cprussin/domicile https://domicile-desktop.com/manganese \
  https://domicile-desktop.com/docs; do
  "$DOMICILE_BIN" open "$page"
  settle 3
done
settle 5
"$DOMICILE_BIN" send-shell launcher '!t'
settle 3
shot tour-window-search
