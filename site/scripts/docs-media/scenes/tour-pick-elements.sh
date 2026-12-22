# The browser page's Pick elements: two parts of a page picked, with a note.

desktop @domicile-desktop/manganese
"$DOMICILE_BIN" open https://domicile-desktop.com/
settle 8
"$DOMICILE_BIN" send-shell browser pick
settle 1
page="$("$DOMICILE_BIN" list-windows --json | jq -r 'first(.[] | select(.kind == "browser") | .id)')"
press "$page" heading "You"
press "$page" link "See what"
# The link around the words that were clicked.
press shell button "Widen Span"
keys -d 60 "Make these two line up"
# Off the page, so nothing else is outlined.
hover 960 16
settle 1
shot tour-pick-elements
