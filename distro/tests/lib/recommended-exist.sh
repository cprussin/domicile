#!/bin/sh
# Checks that this distribution has every package the installed Domicile
# recommends. A package manager skips one that isn't there without a word.
#
# Run by `distro/tests/distro-packages-install.sh` in the container, after the
# install. Prints a `PASS:` or `FAIL:` line per package and exits 1 if any
# failed.
set -u

# What it recommends, one per line, and whether a repository has `$1`.
if command -v dpkg-query >/dev/null; then
  recommended() {
    # shellcheck disable=SC2016 # `dpkg-query` expands it.
    dpkg-query -W -f '${Recommends}\n' domicile | sed 's/, */\n/g; s/ *([^)]*)//g'
  }
  # Installing it also finds a package that only provides the name.
  exists() { apt-get install --simulate --no-install-recommends "$1"; }
elif command -v pacman >/dev/null; then
  recommended() {
    sed -n '/^%OPTDEPENDS%$/,/^$/p' /var/lib/pacman/local/domicile-[0-9]*/desc |
      sed -n 's/:.*//p'
  }
  exists() { pacman -Sp "$1"; }
else
  recommended() { rpm -q --recommends domicile; }
  # What they exit with doesn't always say whether they found one.
  if command -v zypper >/dev/null; then
    exists() {
      zypper --non-interactive --no-refresh search --match-exact --provides "$1" |
        grep ' | '
    }
  else
    exists() { dnf -q repoquery --whatprovides "$1" | grep .; }
  fi
fi

NAMES="$(mktemp)"
recommended >"$NAMES"
if [ ! -s "$NAMES" ]; then
  echo "FAIL: the package recommends nothing, so there is nothing to check"
  exit 1
fi

FAILED=0
while read -r name; do
  if out="$(exists "$name" </dev/null 2>&1)"; then
    echo "PASS: $name, which it recommends, exists"
  else
    echo "FAIL: $name, which it recommends, exists"
    echo "$out" | tail -5 | sed 's/^/    /'
    FAILED=$((FAILED + 1))
  fi
done <"$NAMES"

[ "$FAILED" -eq 0 ]
