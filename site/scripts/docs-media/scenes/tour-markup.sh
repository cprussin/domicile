# The screenshots page's Mark up: an arrow and a box drawn on a shot of the
# desk, before it is saved.

desktop @domicile-desktop/manganese
photo
"$DOMICILE_BIN" open https://domicile-desktop.com/
settle 8
"$DOMICILE_BIN" send-shell layout toggle split
settle 1
"$DOMICILE_BIN" send-shell screenshot
settle 2
press shell button "Mark up"
settle 1
# With the arrow, picked to begin with.
drag 900 860 690 720
press shell button Box
drag 1100 652 1246 698
# Off the picture.
hover 1700 1100
settle 1
shot tour-markup
