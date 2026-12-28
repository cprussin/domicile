#!/usr/bin/env bash
# Tests which end the Electron certificates guard blames and which results it
# passes.
#
# Runs the verdict block from `guard-electron-certificates.sh` itself, not a copy,
# like the other guards' tests. Key case: a page whose certificate the app
# refused that loaded anyway is a failure even when everything else worked.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-electron-certificates.sh"
[ -f "$GUARD" ] || {
  echo "no guard at $GUARD" >&2
  exit 1
}

BLOCK="$(awk '/^FAILURE=""$/,/^esac$/' "$GUARD")"
[ -n "$BLOCK" ] || {
  echo "no verdict block in $GUARD — its markers moved. Fix this test with it." >&2
  exit 1
}

FAILED=0
expect() {
  local what="$1" want="$2" got="$3"
  if [ "$got" = "$want" ]; then
    printf '  ok    %s\n' "$what"
  else
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$what" "$want" "$got"
    FAILED=$((FAILED + 1))
  fi
}

verdict() { # $1 MEASURED
  (
    MEASURED="$1"
    eval "$BLOCK"
    if [ -n "$PASSED" ]; then
      echo "pass"
    elif [ -n "$FAILURE" ]; then
      echo "fail"
    else
      echo "neither"
    fi
  )
}

says() { # $1 MEASURED, $2 what the sentence must contain
  case "$(
    MEASURED="$1"
    eval "$BLOCK"
    echo "$FAILURE"
  )" in
  *"$2"*) echo yes ;;
  *) echo no ;;
  esac
}

# MEASURED is "<ready> <asked> <accepted> <refused> <left> <final> <again>
# <tls>".
echo "the claim — an app has the last word on its pages' certificates"
expect "every answer taken is the pass" "pass" "$(verdict "1 1 1 1 1 1 1 1")"
expect "no hello is a failure" "fail" "$(verdict "0 0 0 0 0 0 0 0")"
expect "and points at the socket's guard" "yes" \
  "$(says "0 0 0 0 0 0 0 0" "guard-electron-socket.sh")"
expect "an app never asked is a failure" "fail" "$(verdict "1 0 0 0 0 0 0 0")"
expect "and names what puts the check in front" "yes" \
  "$(says "1 0 0 0 0 0 0 0" "FrontElectronCertificates")"
expect "an app asked the wrong thing is a failure" "fail" \
  "$(verdict "1 0 1 1 1 1 1 1")"
expect "and names what it was asked" "yes" \
  "$(says "1 0 1 1 1 1 1 1" "ElectronCertificateCheckAsked")"
expect "an accepted page that didn't load is a failure" "fail" \
  "$(verdict "1 1 0 1 1 1 1 1")"
expect "a refused page that loaded is a failure" "fail" \
  "$(verdict "1 1 1 0 1 1 1 1")"
expect "and names what forgets the last answer" "yes" \
  "$(says "1 1 1 0 1 1 1 1" "CertificateChecksChanged")"
expect "the engine's own result not standing is a failure" "fail" \
  "$(verdict "1 1 1 1 0 1 1 1")"
expect "a refused page the user can load anyway is a failure" "fail" \
  "$(verdict "1 1 1 1 1 0 1 1")"
expect "and names what offers it" "yes" \
  "$(says "1 1 1 1 1 0 1 1" "ProceedPastWarning")"
expect "an error let through without asking again is a failure" "fail" \
  "$(verdict "1 1 1 1 1 1 0 1")"
expect "and names what must not remember it" "yes" \
  "$(says "1 1 1 1 1 1 0 1" "DomicileRemembersAllowedCertificates")"
expect "TLS the app turned off is a failure" "fail" \
  "$(verdict "1 1 1 1 1 1 1 0")"
expect "and names what narrows it" "yes" \
  "$(says "1 1 1 1 1 1 1 0" "ElectronSslConfig")"
expect "an empty measurement is a failure" "fail" "$(verdict "")"

[ "$FAILED" -eq 0 ] && echo "all ok"
exit "$FAILED"
