#!/usr/bin/env bash
# Puts statusline.sh before the status line command in Claude Code's settings, or takes it out again.
# install.sh and uninstall.sh run this; it can be run by hand too.
set -euo pipefail

NL=$'\n'
NAME="/mods/usage/statusline.sh'"
IN_USE="/mods/usage/statusline.sh"
# The command from before stays as it was between the braces, so it runs in the same shell with the same input.
# Should the script be gone one day, `cat` hands that input on and the status line still shows.
BEFORE=" || cat; } | {$NL"
AFTER="$NL}"
ALONE=" || cat; } >/dev/null 2>&1"

usage() {
  cat <<'TEXT'
Usage: connect.sh on | off | check [Herdr home]

  on      put statusline.sh before the status line command in Claude Code's settings
  off     take it out again; the command from before is back
  check   say "on", "off", or "none" without a Claude Code settings folder

The settings are ~/.claude/settings.json, or settings.json in CLAUDE_CONFIG_DIR.
TEXT
}

die() {
  printf 'connect.sh: %s\n' "$1" >&2
  exit 1
}

pick_json_tool() {
  if python3 -c 'import json' >/dev/null 2>&1; then
    json_tool=python3
  elif node -e '' >/dev/null 2>&1; then
    json_tool=node
  elif jq -n 1 >/dev/null 2>&1; then
    json_tool=jq
  else
    return 1
  fi
}

# The status line command in the settings on stdin, or nothing. Fails when they are not a JSON object.
read_command() {
  case "$json_tool" in
    python3)
      python3 -c '
import json, sys
line = json.load(sys.stdin.buffer).get("statusLine")
command = line.get("command") if isinstance(line, dict) else None
sys.stdout.buffer.write((command if isinstance(command, str) else "").encode("utf-8"))
'
      ;;
    node)
      node -e '
const data = JSON.parse(require("fs").readFileSync(0, "utf8"));
if (!data || typeof data !== "object" || Array.isArray(data)) process.exit(1);
const command = data.statusLine?.command;
process.stdout.write(typeof command === "string" ? command : "");
'
      ;;
    jq) jq -er 'if type == "object" then (.statusLine | objects | .command | strings) // "" else error("no object") end' ;;
  esac
}

# The settings on stdin with $1 as the status line command, or without a status line when $1 is empty.
with_command() {
  case "$json_tool" in
    python3)
      python3 -c '
import json, sys
data, command = json.load(sys.stdin.buffer), sys.argv[1]
if command:
    line = data.get("statusLine")
    data["statusLine"] = {**(line if isinstance(line, dict) else {}), "type": "command", "command": command}
else:
    data.pop("statusLine", None)
sys.stdout.buffer.write((json.dumps(data, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))
' "$1"
      ;;
    node)
      node -e '
const data = JSON.parse(require("fs").readFileSync(0, "utf8"));
const command = process.argv[1];
if (command) data.statusLine = { ...Object(data.statusLine), type: "command", command };
else delete data.statusLine;
process.stdout.write(JSON.stringify(data, null, 2) + "\n");
' -- "$1"
      ;;
    jq)
      jq --arg command "$1" '
if $command == "" then del(.statusLine)
else .statusLine = ((.statusLine | objects) // {}) + { type: "command", command: $command } end'
      ;;
  esac
}

# The command $1 as it was before the script went in. Fails when the script is not in it the way `on` puts it.
without_script() {
  local rest
  case "$1" in
    "{ sh '"*"$NAME$BEFORE"*"$AFTER")
      rest=${1#*"$NAME$BEFORE"}
      printf '%s' "${rest%"$AFTER"}"
      ;;
    "{ sh '"*"$NAME$ALONE") ;;
    *) return 1 ;;
  esac
}

# The file behind $1 when that is a link.
behind() {
  local file=$1 to
  while [ -L "$file" ]; do
    to=$(readlink "$file")
    case "$to" in
      /*) file=$to ;;
      *) file=${file%/*}/$to ;;
    esac
  done
  printf '%s' "$file"
}

# Puts $1 in place of the settings read before ($text), which stay as $backup when $2 is 1.
replace() {
  local file
  file=$(behind "$settings")
  if [ ! -w "${file%/*}" ] || { [ -f "$file" ] && [ ! -w "$file" ]; }; then die "cannot write $file"; fi
  new="$file.herdr-app-config.$$"
  trap 'rm -f "$new"' EXIT
  # Keeps who may read it; the settings can hold keys.
  if [ -f "$file" ]; then cp -p "$file" "$new"; fi
  printf '%s\n' "$1" >"$new"
  if [ "$(cat "$file" 2>/dev/null)" != "$text" ]; then die "$settings changed in the meantime; it was left as it is, so run this again"; fi
  if [ "$2" -eq 1 ] && [ -f "$file" ]; then cp -p "$file" "$backup"; fi
  # Claude Code reads the file as soon as it changes, so it is replaced in one step.
  mv -f "$new" "$file"
}

# What connecting leaves behind once the script is out of the settings.
clean() {
  rm -f "$backup" "${HOME:-}/.cache/herdr-app-config"/claude-*
  rmdir "${HOME:-}/.cache/herdr-app-config" 2>/dev/null || true
}

main() {
  local action=${1:-} root=${2:-}
  case "$action" in
    on | off | check) ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      usage >&2
      exit 1
      ;;
  esac
  if [ -z "$root" ]; then root="$(dirname "${BASH_SOURCE[0]}")/../.."; fi
  local script command="" before next json_tool="" text="" folder=${CLAUDE_CONFIG_DIR:-${HOME:-}/.claude}
  local settings="$folder/settings.json" backup="$folder/settings.json.before-herdr-app-config"
  script="'$(printf '%s' "$(cd "$root" && pwd)$IN_USE" | sed "s/'/'\\\\''/g")'"

  if [ ! -d "$folder" ]; then
    if [ "$action" = on ]; then die "no Claude Code settings folder at $folder (run Claude Code once, or set CLAUDE_CONFIG_DIR)"; fi
    if [ "$action" = check ]; then printf 'none\n'; fi
    exit 0
  fi
  if [ -f "$settings" ]; then text=$(cat "$settings"); fi
  if ! pick_json_tool; then
    if [ "$action" != off ]; then die "this needs python3, node or jq"; fi
    case "$text" in
      *"$IN_USE"*) die "this needs python3, node or jq; without them, take $IN_USE out of the status line command in $settings by hand" ;;
    esac
    exit 0
  fi
  if [ -f "$settings" ]; then
    command=$(printf '%s' "$text" | read_command 2>/dev/null) || die "could not read $settings as JSON"
  fi

  local connected=0
  case "$command" in *"$script"*) connected=1 ;; esac
  if [ "$action" = check ]; then
    if [ "$connected" -eq 1 ]; then printf 'on\n'; else printf 'off\n'; fi
    exit 0
  fi

  if [ "$action" = off ]; then
    if [ "$connected" -eq 0 ]; then
      # Unless another Herdr home is connected, and still needs them.
      case "$command" in *"$IN_USE"*) ;; *) clean ;; esac
      exit 0
    fi
    next=$(without_script "$command") ||
      die "the status line command in $settings still names $script; it was changed by hand, so take it out by hand"
  else
    if [ "$connected" -eq 1 ]; then exit 0; fi
    before=$(without_script "$command") || before=$command
    if [ -n "$before" ]; then next="{ sh $script$BEFORE$before$AFTER"; else next="{ sh $script$ALONE"; fi
    if sh -n -c "$before" 2>/dev/null && ! sh -n -c "$next" 2>/dev/null; then
      die "the status line command in $settings would not run behind the script, so it was left as it is"
    fi
  fi

  local changed
  changed=$(printf '%s' "${text:-"{}"}" | with_command "$next" 2>/dev/null) || die "could not change $settings"
  if [ "$action" = off ]; then
    replace "$changed" 0
    clean
    printf 'Took the script out of the status line command in %s\n' "$settings"
  else
    replace "$changed" 1
    printf 'Put the script before the status line command in %s' "$settings"
    if [ -n "$text" ]; then printf ' (as it was before: %s)' "${backup##*/}"; fi
    printf '\n'
  fi
}

main "$@"
