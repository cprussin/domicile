# The passwords page: the login panel over FileZilla's sign-in, a username
# being typed. No password manager, so the panel is the shell's own.

FILEZILLA="$(nix build --inputs-from "$ROOT" --no-link --print-out-paths 'nixpkgs#filezilla^out')"
# at-spi2-core's services, for the desktop's session bus: apps share their
# forms over the accessibility bus. FileZilla's name and icon, for the panel.
ACCESSIBILITY="$(nix build --inputs-from "$ROOT" --no-link --print-out-paths 'nixpkgs#at-spi2-core^out')"
export XDG_DATA_DIRS="$ACCESSIBILITY/share:$FILEZILLA/share${XDG_DATA_DIRS:+:$XDG_DATA_DIRS}"

desktop @domicile-desktop/manganese
native "$FILEZILLA/bin/filezilla"
window_titled "Welcome to FileZilla" >/dev/null
settle 2
keys -k Return
# Its Username field.
click 358 164
# Long enough for FileZilla to share its form.
settle 5
"$DOMICILE_BIN" send-shell fill-login
for _ in $(seq 1 20); do
  (shell_spot button "Fill in") >/dev/null 2>&1 && break
  sleep 0.5
done
# Fails if the panel never came. Keys typed to FileZilla would be the wrong
# ones: apps don't get the keymap of the nested sway's keyboard.
shell_spot button "Fill in" >/dev/null
settle 1
keys -d 60 sam
settle 1
shot tour-passwords
