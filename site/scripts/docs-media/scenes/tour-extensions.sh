# The manganese tour's extensions: uBlock Origin Lite's popup, open from its
# button in the tray, over a browser window.

config '{ "extensions": { "web_store": ["ddkjiahejlhfcafbddmgiahcphecmpfh"] } }'
desktop @domicile-desktop/manganese
"$DOMICILE_BIN" open https://domicile-desktop.com/
settle 5
# Once the Web Store download puts it in the tray.
press shell button "uBlock Origin Lite"
settle 3
shot tour-extensions
