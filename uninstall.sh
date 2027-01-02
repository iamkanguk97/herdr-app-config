#!/usr/bin/env bash
set -euo pipefail

MANIFEST=".herdr-app-config.files"
CONNECT="mods/usage/connect.sh"

home=""

usage() {
  cat <<'EOF'
Usage: uninstall.sh

Removes the files install.sh put into the Herdr home (HERDR_APP_HOME, else
~/.config/herdr-app) and the notifier app made from them, and nothing else. If
install.sh changed the status line command in Claude Code's settings, the one
from before is back. Your choices in settings.json and what
Herdr saved for the layout stay.
EOF
}

# Removes the files "$@" from the Herdr home, and the folders they leave empty.
remove() {
  local f dir
  (cd "$home" && rm -f -- "$@")
  for f in "$@"; do
    dir=${f%/*}
    # Stops below layouts/, mods/ and themes/: those are not this script's to remove.
    while [ "$dir" != "${dir#*/}" ]; do
      printf '%s\n' "$dir"
      dir=${dir%/*}
    done
  done | LC_ALL=C sort -ru | while IFS= read -r dir; do
    case "$dir" in
      mods/*/*) ;;
      mods/*)
        # Herdr writes these two into every mod folder; with nothing else left they go too.
        if [ -z "$(find "$home/$dir" -mindepth 1 ! -name jsconfig.json ! -name gpui-kit.d.ts 2>/dev/null | head -n 1)" ]; then
          rm -f "$home/$dir/jsconfig.json" "$home/$dir/gpui-kit.d.ts"
        fi
        ;;
    esac
    rmdir "$home/$dir" 2>/dev/null || true
  done
}

main() {
  case "${1:-}" in
    "") ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      printf 'uninstall.sh: unexpected argument: %s (try --help)\n' "$1" >&2
      exit 1
      ;;
  esac

  home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
  local manifest="$home/$MANIFEST" shown f files=()
  if [ ! -f "$manifest" ]; then
    printf 'Nothing to remove: install.sh has not installed anything into %s\n' "$home"
    exit 0
  fi

  # Switch away from a layout before its file goes.
  shown=$(herdr-app status 2>/dev/null | sed -n 's/^[[:space:]]*"layout":[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1) || shown=""
  if [ -n "$shown" ] && grep -Fxq -- "layouts/$shown.json" "$manifest"; then
    herdr-app "do" layout.switch --name main >/dev/null 2>&1 || true
  fi

  # Claude Code would go on naming a script that is no longer there.
  if grep -Fxq -- "$CONNECT" "$manifest" && [ -f "$home/$CONNECT" ]; then bash "$home/$CONNECT" off || true; fi

  while IFS= read -r f; do files+=("$f"); done <"$manifest"
  remove "${files[@]}"
  rm -f "$manifest"
  # Built by mods/away-alert on this computer, so it is not in the manifest.
  rm -rf "$home/data/away-alert/Herdr.app" "$home/data/away-alert/Herdr.app.sum"
  rmdir "$home/data/away-alert" 2>/dev/null || true
  printf 'Removed %s files from %s\n' "${#files[@]}" "$home"
  printf 'Left as they are: your choices in settings.json, and what Herdr saved for the layout.\n'
}

main "$@"
