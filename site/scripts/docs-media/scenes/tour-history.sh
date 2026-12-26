# The browser page's history: two months imported from Chrome, with the
# calendar and the sites beside it.

"$POINTER_PYTHON/bin/python3" -I "$FIXTURES/history.py" "$SCENE_TMP/config"
desktop @domicile-desktop/manganese
"$DOMICILE_BIN" open domicile://history
history="$(window_titled History)"
press "$history" button Import
press "$history" radio Personal
# The dialog's own: while it is open the page's is not in the tree.
press "$history" button Import
settle 5
# Off the button, so nothing is highlighted.
hover 1500 1100
shot tour-history
