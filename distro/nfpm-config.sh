#!/usr/bin/env bash
# Prints `distro/nfpm.yaml` filled in for one package.
#
#   distro/nfpm-config.sh <stage> <pam> <version> <glibc> [--without-apparmor]
#
# The arguments are the `@…@` values `distro/nfpm.yaml` describes.
# `--without-apparmor` drops the lines between `# AppArmor 4 {` and
# `# AppArmor 4 }`, for releases whose AppArmor predates `userns`.
set -euo pipefail

[ "$#" -eq 4 ] || { [ "$#" -eq 5 ] && [ "$5" = --without-apparmor ]; } || {
  echo "usage: nfpm-config.sh <stage> <pam> <version> <glibc> [--without-apparmor]" >&2
  exit 2
}

DISTRO="$(cd "$(dirname "$0")" && pwd)"

# The packages `$@` as one line that expands to several items of a list.
items() {
  local first="$1"
  shift
  printf '%s' "$first" "${@/#/\\n      - }"
}

# What Fedora and openSUSE name differently: the GStreamer plugins
# `domicile-recorder` loads, and what casting and scanning run. openSUSE's
# `tesseract` is a game, and its `sane-airscan` has no driver in it.
case "$2" in
  opensuse)
    gstreamer="$(items gstreamer-plugins-base gstreamer-plugins-good gstreamer-plugin-pipewire)"
    casting="$(items gstreamer-utils gstreamer-plugins-good gstreamer-plugins-bad gstreamer-plugins-libav gstreamer-plugin-pipewire)"
    scanning="$(items sane-airscan libsane-airscan1 tesseract-ocr poppler-tools)"
    ;;
  *)
    gstreamer="$(items gstreamer1-plugins-base gstreamer1-plugins-good pipewire-gstreamer)"
    casting="$(items gstreamer1 gstreamer1-plugins-good gstreamer1-plugins-bad-free gstreamer1-plugin-libav pipewire-gstreamer)"
    scanning="$(items sane-airscan tesseract poppler-utils)"
    ;;
esac

drop=()
[ "$#" -eq 4 ] || drop=(-e '/^ *# AppArmor 4 {$/,/^ *# AppArmor 4 }$/d')

config="$(sed "${drop[@]}" \
  -e "s|@stage@|$1|g" \
  -e "s|@distro@|$DISTRO|g" \
  -e "s|@pam@|$2|g" \
  -e "s|@version@|$3|g" \
  -e "s|@glibc@|$4|g" \
  -e "s|\"@rpm-gstreamer@\"|$gstreamer|g" \
  -e "s|\"@rpm-casting@\"|$casting|g" \
  -e "s|\"@rpm-scanning@\"|$scanning|g" \
  "$DISTRO/nfpm.yaml")"
if grep -nE '@[a-z]+@' <<<"$config"; then
  echo "nfpm-config.sh: distro/nfpm.yaml has a placeholder this does not fill" >&2
  exit 1
fi
echo "$config"
