# How a scene runs `domicile`. Sourced by `lib.sh`.

# Becomes `domicile` on the shell `$1`, a module's path or a package. A path is
# handed in as a login session hands its own, which runs unasked: nobody is there
# to answer. See "Whose shell is asked about" in docs/SHELL-PERMISSIONS.md.
run_on() { # shell module or package
  case "$1" in
    /*) DOMICILE_PAGE="$1" exec "$DOMICILE_BIN" docs-media ;;
    *) exec "$DOMICILE_BIN" "$1" ;;
  esac
}
