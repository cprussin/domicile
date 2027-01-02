# The screenshots page's markup: an arrow and a box drawn on a shot of the
# desk, before it is saved.

desktop @domicile-desktop/manganese
photo
"$DOMICILE_BIN" open https://domicile-desktop.com/
settle 8
"$DOMICILE_BIN" send-shell layout toggle split
settle 1
"$DOMICILE_BIN" send-shell screenshot
settle 2
press shell button Arrow
drag 1043 829 858 705
press shell button Box
drag 1219 645 1348 686
# Off the picture.
hover 1700 1100
settle 1
shot tour-markup
