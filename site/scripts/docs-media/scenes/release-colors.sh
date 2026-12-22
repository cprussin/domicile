# Release notes: the desktop in its own colors, from the `theme` option, with
# Settings in them beside a document.

config '{
  "theme": { "accent_color": "#e0a458" },
  "shell_options": {
    "theme": { "colors": { "background": "#1f1626", "foreground": "#f5e9dc" } }
  }
}'
desktop @domicile-desktop/manganese
document
"$(dirname "$DOMICILE_BIN")/domicile-settings"
settle 6
"$DOMICILE_BIN" send-shell layout toggle split
settle 3
shot release-colors
