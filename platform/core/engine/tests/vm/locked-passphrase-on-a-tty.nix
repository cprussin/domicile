# The passphrase typed at a locked desk on a tty: real keys unlock it, the
# shell's page hears none of them, and Ctrl+Alt+Delete locks. See
# docs/LOCK.md#who-has-the-passphrase.
#
# Runs the pinned engine, as `tty-on-a-card-with-no-3d.nix` does.
{ pkgs, ttyDesktopTest, ... }:
let
  passphrase = "Hunter 2";
in
ttyDesktopTest {
  name = "locked-passphrase-on-a-tty";
  script = ./locked-passphrase-on-a-tty.py;
  nix = {
    inherit passphrase;
  };
  desktop = "manganese";
  environment = {
    DOMICILE_ENGINE_ARGS = "--remote-debugging-port=9222";
    RUST_LOG = "domicile_compositor=debug";
  };
  machine = {
    users.users.alice.password = passphrase;
    environment.systemPackages = [
      (pkgs.writers.writePython3Bin "lock-screen" {
        libraries = [ pkgs.python3Packages.websockets ];
      } (builtins.readFile ./locked-passphrase-on-a-tty.page.py))
    ];
  };
}
