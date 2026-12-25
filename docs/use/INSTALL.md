# Install

Manganese comes with Domicile, the desktop it runs on. Install it from your
distribution's package manager, or with Nix, then log in to the **Domicile**
session.

Domicile runs on `x86_64` Linux and runs Wayland apps. X11 apps run through
[xwayland-satellite](COMPATIBILITY.md#x11-apps). GPUs, distributions and what is checked:
[What it runs on](COMPATIBILITY.md).

<!-- tab: Debian and Ubuntu -->

Debian 13+ and Ubuntu 24.04+. On Debian 12 and Ubuntu 22.04, write `legacy`
in place of `current`.

```sh
sudo curl -fsSL -o /etc/apt/keyrings/domicile.asc https://packages.domicile-desktop.com/domicile.asc
echo "deb [signed-by=/etc/apt/keyrings/domicile.asc] https://packages.domicile-desktop.com/apt current main" |
  sudo tee /etc/apt/sources.list.d/domicile.list
sudo apt update && sudo apt install domicile
```

<!-- tab: Fedora -->

Fedora and RHEL 10+.

```sh
sudo tee /etc/yum.repos.d/domicile.repo <<'REPO'
[domicile]
name=Domicile
baseurl=https://packages.domicile-desktop.com/rpm/fedora
gpgcheck=1
repo_gpgcheck=1
gpgkey=https://packages.domicile-desktop.com/domicile.asc
REPO
sudo dnf install domicile
```

<!-- tab: openSUSE -->

openSUSE Tumbleweed.

```sh
sudo rpm --import https://packages.domicile-desktop.com/domicile.asc
sudo zypper addrepo --gpgcheck https://packages.domicile-desktop.com/rpm/opensuse domicile
sudo zypper install domicile
```

<!-- tab: Arch -->

Install `domicile-bin` from the AUR, or add the repository:

```sh
curl -fsSL -o domicile.asc https://packages.domicile-desktop.com/domicile.asc
sudo pacman-key --add domicile.asc
sudo pacman-key --lsign-key "$(gpg --show-keys --with-colons domicile.asc | awk -F: '/^fpr/ {print $10; exit}')"
printf '[domicile]\nServer = https://packages.domicile-desktop.com/arch/$arch\n' |
  sudo tee -a /etc/pacman.conf
sudo pacman -Syu domicile
```

<!-- tab: NixOS -->

Add the flake to your system and home configurations. A complete flake that
does it: [`examples/nixos`](/examples/nixos).

```nix
# configuration.nix
{
  imports = [domicile.nixosModules.default];
  programs.domicile.enable = true;
  services.displayManager.defaultSession = "domicile";

  nix.settings = {
    substituters = [ "https://packages.domicile-desktop.com/nix" ];
    trusted-public-keys = [ "packages.domicile-desktop.com-2:+TorPPTN/N/cgo1D2/+67rXvOw9VcJXx0Uw3kWaIAqo=" "packages.domicile-desktop.com-1:iAulr298MtC52WMi2GPI8bqPEvOXHoQtSRAGOo0ny90=" ];
  };
}
```

```nix
# home.nix
{
  imports = [domicile.homeManagerModules.default];
  programs.domicile = {
    enable = true;
    shell = "${domicile.packages.${system}.manganese}/shell.js";
  };
}
```

The system module adds the login session, the password check for the lock
screen, battery and casting support. The home module writes your
[config file](CONFIGURE.md#home-manager).

`nix.settings` adds Domicile's binary cache, so a rebuild downloads Domicile
instead of compiling it. The cache holds every `release` and `stable` commit.

<!-- /tabs -->

Your package manager keeps Domicile up to date. The repositories hold the
three newest releases.

## After installing

Log out, and pick **Domicile** in your login screen. It starts manganese.

Then read [First steps](FIRST-STEPS.md).

## Try it first

With [Nix](https://nixos.org/download), run manganese in a window on your
current desktop, with nothing installed:

```sh
nix run github:cprussin/domicile/release#manganese
```

From a console login, the same command takes the whole screen.

`nix run` installs nothing on the system, so the password check the lock
screen uses (`/etc/pam.d/domicile`) is missing. Without it the screen doesn't
lock, not even when the computer sleeps, and a notification says so. To lock,
install a package or add the file ([LOCK.md](../LOCK.md#verifiers)).

Installed already? From a terminal on your current Wayland desktop:

```sh
domicile @domicile-desktop/manganese
```

## Going back to an older version

An older version empties the databases websites saved in a newer one, for
good. Element keeps its encryption keys in one. Before you update, log out of
Domicile and keep a copy, from a console:

```sh
cp -a ~/.local/state/domicile/profile ~/domicile-profile-before
```

To go back, log out, install the older version, and put the copy back before
you log in:

```sh
mv ~/.local/state/domicile/profile ~/domicile-profile-newer
cp -a ~/domicile-profile-before ~/.local/state/domicile/profile
```

## The newest build

To run the newest `stable` build before it is released, download its package
from [`packages-latest`](https://github.com/cprussin/domicile-builds/releases/tag/packages-latest)
and check it:

```sh
base=https://github.com/cprussin/domicile-builds/releases/download/packages-latest
pkg=domicile_amd64.deb   # your package from the table below
curl -fL -O "$base/$pkg" -O "$base/SHA256SUMS"
sha256sum --check --ignore-missing SHA256SUMS
```

| Distribution | Install |
|---|---|
| Debian 13+, Ubuntu 24.04+ | `sudo apt install ./domicile_amd64.deb` |
| Debian 12, Ubuntu 22.04 | `sudo apt install ./domicile_amd64.noapparmor.deb` |
| Fedora, RHEL 10+ | `sudo dnf install ./domicile-fedora.x86_64.rpm` |
| openSUSE Tumbleweed | `sudo zypper install --allow-unsigned-rpm ./domicile-opensuse.x86_64.rpm` |
| Arch | `sudo pacman -U ./domicile-x86_64.pkg.tar.zst` |

Download and install it again to upgrade. With the package repository added
too, your package manager keeps this build until a newer release.

More detail, including Nix on another distribution:
[RUNNING-A-DESKTOP.md](../RUNNING-A-DESKTOP.md).
