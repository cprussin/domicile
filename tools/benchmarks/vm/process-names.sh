# shellcheck shell=bash
# What the benchmark calls a process, from its program's name and its command
# line, its arguments a space apart. Sourced by desktops.nix's bench-top,
# bench-threads and bench-editor-processes.

# The program, `electron-host` for one of Domicile's Electron hosts and what
# they start: the engine's own program, run as Node with the loader
# (distro/electron-host). It's named for its threads or `chrome`, so only its
# command line tells it from the engine. No other program is run like that.
program_of() {
  case "$2" in
    *" --import="*) echo electron-host ;;
    *) echo "$1" ;;
  esac
}

# The script a command line runs, not the loader imported before it. The
# host's utility processes all run one script, so each goes by the module it
# was forked with, as a Node service (Electron's utilityProcess).
script_of() {
  local module script
  case "$1" in
    *"/utility-process-child.ts "*)
      module=${1#*/utility-process-child.ts }
      module=${module%% *}
      echo "node-service:${module##*/}"
      ;;
    *)
      script=$(sed 's/ --import=[^ ]*//g' <<<"$1" |
        grep -oE '[^ /]+\.(ts|js|mjs|cjs)( |$)' | head -1) || true
      echo "${script% }"
      ;;
  esac
}

# Whose host: Domicile runs Slack's and the editor's from one program.
app_of() {
  grep -oE 'slack|codium|vscode' <<<"$1" | head -1 || true
}

# Chromium's option of that name: a process's type, or a utility's service.
option_of() {
  grep -oE -- "--$1=[^ ]*" <<<"$2" | head -1 | cut -d= -f2 || true
}

# A program for the memory table: Chromium's by type and service, and hosts
# and Bun by script, a host's with its app.
process_name() {
  local app part program service
  program=$(program_of "$1" "$2")
  case "$program" in
    electron-host | bun)
      part=$(script_of "$2")
      ;;
    *)
      part=$(option_of type "$2")
      service=$(option_of utility-sub-type "$2")
      part="$part${service:+:$service}"
      ;;
  esac
  if [ "$program" = electron-host ]; then
    app=$(app_of "$2")
    part="$part${app:+:$app}"
  fi
  echo "$program${part:+[$part]}"
}

# Whose threads, for the CPU table: Chromium's by type, a host's by app.
thread_owner() {
  local program part
  program=$(program_of "$1" "$2")
  case "$program" in
    electron-host) part=$(app_of "$2") ;;
    *) part=$(option_of type "$2") ;;
  esac
  echo "$program${part:+[$part]}"
}

# One of the editor's processes: Chromium's most exact type, and the script.
editor_process() {
  local script type
  type=$(option_of utility-sub-type "$2")
  type=${type:-$(option_of type "$2")}
  script=$(script_of "$2")
  echo "$(program_of "$1" "$2")${type:+[$type]}${script:+ $script}"
}
