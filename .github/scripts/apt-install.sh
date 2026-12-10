#!/usr/bin/env bash
# Install apt packages on a GitHub-hosted runner, with retries.
#
#   .github/scripts/apt-install.sh libxkbcommon-dev libwayland-dev
#
# - Retries: `apt-get update` against Azure's mirrors often fails or hangs.
# - A `timeout` on each attempt: a stuck mirror otherwise holds the job until
#   GitHub kills it.
# - Failed attempts before the last are warnings, so a run that succeeds on a
#   retry stays green.
# - Retries skip Azure's mirror: it sometimes serves at tens of kB/s for a
#   whole job, so every attempt against it times out. The runner's sources use
#   `mirror+file:/etc/apt/apt-mirrors.txt`, which lists Azure first and
#   archive.ubuntu.com next; deleting the Azure line makes apt use the next
#   one. Packages fetched before the switch stay in apt's cache.
# - `--no-install-recommends`: recommends pull in large packages (weston's pull
#   in ffmpeg) that slow mirrors time out on.
# - `declare -f` carries the function into `bash -c`, because `timeout` cannot
#   run a shell function.
# - Some ubuntu-26.04 runners boot with an empty `ubuntu.sources`, so apt sees
#   no Ubuntu archive (actions/runner-images#15501). The script writes the
#   source the image would have: the release's suites from the mirror list.
set -euo pipefail

APT_ETC="${DOMICILE_APT_ETC:-/etc/apt}"
OS_RELEASE="${DOMICILE_OS_RELEASE:-/etc/os-release}"

[ "$#" -gt 0 ] || {
  echo "usage: apt-install.sh <package>..." >&2
  exit 2
}

ubuntu_sources="$APT_ETC/sources.list.d/ubuntu.sources"
if [ ! -s "$ubuntu_sources" ]; then
  codename="$(. "$OS_RELEASE" && echo "$VERSION_CODENAME")"
  echo "::warning::$ubuntu_sources names no archive; writing the $codename one" >&2
  sudo tee "$ubuntu_sources" >/dev/null <<SOURCES
Types: deb
URIs: mirror+file:/etc/apt/apt-mirrors.txt
Suites: $codename $codename-updates $codename-backports $codename-security
Components: main restricted universe multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
SOURCES
fi

install() {
  sudo apt-get update && sudo apt-get install -y --no-install-recommends "$@"
}

for attempt in 1 2 3; do
  if [ "$attempt" -gt 1 ]; then
    sudo sed -i '/azure\.archive\.ubuntu\.com/d' /etc/apt/apt-mirrors.txt
  fi
  if timeout --kill-after=10 300 \
       bash -c "$(declare -f install); install $*"; then
    exit 0
  fi
  echo "::warning::apt attempt $attempt failed or timed out" >&2
  if [ "$attempt" -lt 3 ]; then
    sleep $((attempt * 5))
  fi
done
echo "::error::apt did not succeed in three attempts" >&2
exit 1
