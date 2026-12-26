# The manganese page's "Configure it your way": the Settings app on its
# Appearance page, with the clock set to 12-hour in the config.

config '{ "shell_options": { "clock": { "format": "12h" } } }'
desktop @domicile-desktop/manganese
"$(dirname "$DOMICILE_BIN")/domicile-settings"
press "$(window_titled Settings)" button Appearance
settle 2
shot configure-settings
