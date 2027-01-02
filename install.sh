#!/usr/bin/env bash
set -euo pipefail

TARBALL="${HERDR_APP_CONFIG_TARBALL:-https://github.com/iamkanguk97/herdr-app-config/archive/refs/heads/main.tar.gz}"
MANIFEST=".herdr-app-config.files"
CONNECT="mods/usage/connect.sh"
# Empty when the script is piped into bash. Read here: inside a function bash 5 reports "bash".
SELF="${BASH_SOURCE[0]:-}"
US=$'\x1f'
RS=$'\x1e'
NL=$'\n'

home=""
tmp=""
json_tool=""
opt_keys=() opt_kinds=() opt_labels=() opt_defaults=() opt_values=() opt_descs=() opt_saved=()
chosen=()
at=0
listing=0
tty_state=""
HI=$'\033[1;36m'
PLAIN=$'\033[0m'
if [ -n "${NO_COLOR:-}" ]; then HI="" PLAIN=""; fi

usage() {
  cat <<'EOF'
Usage: install.sh [--yes] [--<option> <value> ...]

Copies layouts/, mods/ and themes/ into the Herdr home (HERDR_APP_HOME, else
~/.config/herdr-app). Files it did not install are never overwritten; running
it again updates the files it installed.

  -y, --yes            ask nothing and leave the options as they are
  --<option> <value>   set an option of the layout, for example
                       --season winter --effects light --season-colors off
  --status-line on     have Claude Code's status line command keep the 5h and
                       Week limits for the Usage block (changes
                       ~/.claude/settings.json); off undoes it
  -h, --help           show this help

Without --yes, each option not given as a flag is asked in the terminal.
EOF
}

die() {
  printf 'install.sh: %s\n' "$1" >&2
  exit 1
}

contains() {
  local want=$1 v
  shift
  for v in "$@"; do
    if [ "$v" = "$want" ]; then return 0; fi
  done
  return 1
}

join() {
  local sep=$1 out=$2 v
  shift 2
  for v in "$@"; do out+="$sep$v"; done
  printf '%s' "$out"
}

list_files() {
  local root
  cd "$1"
  for root in mods themes layouts; do
    # Herdr writes jsconfig.json and .d.ts files into mod folders; they are not part of a mod.
    find "$root" -type f ! -name ".*" ! -name jsconfig.json ! -name "*.d.ts" | LC_ALL=C sort
  done
}

pick_json_tool() {
  if python3 -c 'import json' >/dev/null 2>&1; then
    json_tool=python3
  elif node -e '' >/dev/null 2>&1; then
    json_tool=node
  elif jq -n 1 >/dev/null 2>&1; then
    json_tool=jq
  fi
}

# One line per option of the layout file $1: key, kind, label, default, values, description.
read_options() {
  case "$json_tool" in
    python3)
      python3 -c '
import json, sys
for key, o in json.load(open(sys.argv[1], encoding="utf-8")).get("options", {}).items():
    if o.get("kind") == "switch":
        default, values = ("on" if o.get("default") else "off"), ["on", "off"]
    elif o.get("kind") == "choice":
        default, values = o["default"], [c["value"] for c in o["choices"]]
    else:
        continue
    desc = o.get("description", "").replace("\t", " ").replace("\n", "\\n")
    line = "\x1f".join([key, o["kind"], o["label"], default, "\x1e".join(values), desc])
    sys.stdout.buffer.write(line.encode("utf-8") + b"\n")
' "$1"
      ;;
    node)
      node -e '
const options = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).options || {};
for (const [key, o] of Object.entries(options)) {
  let def, values;
  if (o.kind === "switch") [def, values] = [o.default ? "on" : "off", ["on", "off"]];
  else if (o.kind === "choice") [def, values] = [o.default, o.choices.map((c) => c.value)];
  else continue;
  const desc = (o.description || "").replace(/\t/g, " ").replace(/\n/g, "\\n");
  console.log([key, o.kind, o.label, def, values.join("\x1e"), desc].join("\x1f"));
}
' "$1"
      ;;
    jq)
      jq -r '
(.options // {}) | to_entries[] | .key as $key | .value as $o
| if $o.kind == "switch" then [(if $o.default then "on" else "off" end), "on\u001eoff"]
  elif $o.kind == "choice" then [$o.default, ([$o.choices[].value] | join("\u001e"))]
  else empty end
| [$key, $o.kind, $o.label, .[0], .[1], (($o.description // "") | gsub("\t"; " ") | gsub("\n"; "\\n"))]
| join("\u001f")
' "$1"
      ;;
  esac
}

# settings.json on stdin; arguments: the layout name, then key, kind, value for each choice.
write_options() {
  case "$json_tool" in
    python3)
      python3 -c '
import json, sys
data = json.load(sys.stdin.buffer)
saved = data.setdefault("layouts", {}).setdefault(sys.argv[1], {})
rest = sys.argv[2:]
for key, kind, value in zip(rest[0::3], rest[1::3], rest[2::3]):
    saved[key] = (value == "on") if kind == "switch" else value
sys.stdout.buffer.write((json.dumps(data, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))
' "$@"
      ;;
    node)
      node -e '
const data = JSON.parse(require("fs").readFileSync(0, "utf8"));
const [layout, ...rest] = process.argv.slice(1);
const layouts = (data.layouts = data.layouts || {});
const saved = (layouts[layout] = layouts[layout] || {});
for (let i = 0; i < rest.length; i += 3) saved[rest[i]] = rest[i + 1] === "switch" ? rest[i + 2] === "on" : rest[i + 2];
process.stdout.write(JSON.stringify(data, null, 2) + "\n");
' "$@"
      ;;
    jq)
      jq --arg layout "$1" '
reduce ($ARGS.positional as $p | range(0; $p | length; 3) | $p[.:. + 3]) as [$key, $kind, $value]
  (.; .layouts[$layout][$key] = (if $kind == "switch" then $value == "on" else $value end))
' --args "${@:2}"
      ;;
  esac
}

# One line per option saved for layout $2 in the settings file $1: key and value.
read_saved() {
  case "$json_tool" in
    python3)
      python3 -c '
import json, sys
try:
    saved = json.load(open(sys.argv[1], encoding="utf-8"))["layouts"][sys.argv[2]].items()
except Exception:
    saved = []
for key, value in saved:
    if isinstance(value, bool):
        value = "on" if value else "off"
    if isinstance(value, str):
        sys.stdout.buffer.write((key + "\x1f" + value).encode("utf-8") + b"\n")
' "$1" "$2"
      ;;
    node)
      node -e '
let saved = {};
try {
  saved = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).layouts[process.argv[2]];
} catch (error) {}
for (const [key, value] of Object.entries(Object(saved))) {
  const text = typeof value === "boolean" ? (value ? "on" : "off") : value;
  if (typeof text === "string") console.log(key + "\x1f" + text);
}
' "$1" "$2"
      ;;
    jq)
      jq -r --arg layout "$2" '
(.layouts[$layout]? // {}) | objects | to_entries[] | .key as $key | .value
| if type == "boolean" then (if . then "on" else "off" end) else . end
| strings | $key + "\u001f" + .
' "$1" 2>/dev/null || true
      ;;
  esac
}

option_index() {
  local i
  for ((i = 0; i < ${#opt_keys[@]}; i++)); do
    if [ "${opt_keys[i]}" = "$1" ]; then
      printf '%s' "$i"
      return 0
    fi
  done
  return 1
}

option_flags() {
  local i out=""
  for ((i = 0; i < ${#opt_keys[@]}; i++)); do out+="${out:+, }--${opt_keys[i]//_/-}"; done
  printf '%s' "$out"
}

# Asks option $1 as question $2 on the terminal open as fd 3, for a typed answer.
# An empty answer leaves the option as it is.
ask() {
  local i=$1 allowed answer
  IFS=$RS read -r -a allowed <<<"${opt_values[i]}"
  printf '\n%s. %s\n\n' "$2" "${opt_labels[i]}" >&3
  if [ -n "${opt_descs[i]}" ]; then printf '%s\n\n' "${opt_descs[i]//\\n/$NL}" >&3; fi
  while :; do
    printf '%s (default %s): ' "$(join " / " "${allowed[@]}")" "${opt_defaults[i]}" >&3
    IFS= read -r answer <&3 || return 0
    if [ -z "$answer" ]; then return 0; fi
    if contains "$answer" "${allowed[@]}"; then
      chosen+=("${opt_keys[i]}" "${opt_kinds[i]}" "$answer")
      return 0
    fi
    printf '"%s" is not one of them.\n' "$answer" >&3
  done
}

# Draws "$@" as a list on fd 3 with the pointer on item $at, after going $1 lines back up.
draw() {
  local up=$1 j=0 item
  shift
  if [ "$up" -gt 0 ]; then printf '\033[%dA' "$up" >&3; fi
  for item in "$@"; do
    if [ "$j" -eq "$at" ]; then
      printf '\r\033[K%s❯ %s%s\n' "$HI" "$item" "$PLAIN" >&3
    else
      printf '\r\033[K  %s\n' "$item" >&3
    fi
    j=$((j + 1))
  done
}

# Moves the pointer over "$@" with the arrow keys, starting on item $at, until Enter.
point() {
  local key rest
  draw 0 "$@"
  while IFS= read -rsn1 key <&3; do
    case "$key" in
      "") break ;;
      # A Ctrl-C pressed between two reads, where it is a key and not a signal (see stty -isig).
      $'\003') exit 130 ;;
      $'\033')
        rest=""
        # An arrow key sends two more bytes right away; after Esc alone the wait runs out.
        IFS= read -rsn2 -t 1 rest <&3 || true
        case "$rest" in
          "[A" | OA) if [ "$at" -gt 0 ]; then at=$((at - 1)); fi ;;
          "[B" | OB) if [ "$at" -lt $(($# - 1)) ]; then at=$((at + 1)); fi ;;
        esac
        draw $# "$@"
        ;;
    esac
  done
  return 0
}

# Asks option $1 as question $2 on the terminal open as fd 3, as a list to move the pointer over.
# The pointer starts on the saved choice, else on the default; Enter there leaves the option as it is.
choose() {
  local i=$1 allowed=() lines=() line j start=0
  IFS=$RS read -r -a allowed <<<"${opt_values[i]}"
  if [ -n "${opt_descs[i]}" ]; then
    while IFS= read -r line; do lines+=("$line"); done <<<"${opt_descs[i]//\\n/$NL}"
  fi
  for ((j = 0; j < ${#allowed[@]}; j++)); do
    if [ "${allowed[j]}" = "${opt_saved[i]:-${opt_defaults[i]}}" ]; then start=$j; fi
  done
  at=$start
  printf '\n%s. %s\n\n' "$2" "${opt_labels[i]}" >&3
  if [ ${#lines[@]} -eq ${#allowed[@]} ]; then
    # One line of the description for each choice: the lines are the list.
    point "${lines[@]}"
  else
    if [ ${#lines[@]} -gt 0 ]; then printf '%s\n\n' "${opt_descs[i]//\\n/$NL}" >&3; fi
    point "${allowed[@]}"
  fi
  if [ "$at" -ne "$start" ]; then chosen+=("${opt_keys[i]}" "${opt_kinds[i]}" "${allowed[at]}"); fi
}

# Gives the terminal back as it was before the lists were shown.
restore_terminal() {
  if [ "$listing" -eq 1 ]; then
    listing=0
    if [ -n "$tty_state" ]; then stty "$tty_state" </dev/tty 2>/dev/null || true; fi
    printf '\033[?25h' 2>/dev/null >/dev/tty || true
  fi
}

# The setup's files that the list of installed files does not name.
unlisted() {
  if [ -f "$home/$MANIFEST" ]; then grep -Fxvf "$home/$MANIFEST" "$tmp/files"; else cat "$tmp/files"; fi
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
  local yes=0 flag_keys=() flag_values=() key value
  while [ $# -gt 0 ]; do
    case "$1" in
      -y | --yes) yes=1 ;;
      -h | --help)
        usage
        exit 0
        ;;
      --*)
        key=${1#--}
        case "$key" in
          *=*)
            value=${key#*=}
            key=${key%%=*}
            ;;
          *)
            if [ $# -lt 2 ]; then die "$1 needs a value"; fi
            value=$2
            shift
            ;;
        esac
        flag_keys+=("${key//-/_}")
        flag_values+=("$value")
        ;;
      *) die "unexpected argument: $1 (try --help)" ;;
    esac
    shift
  done

  home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
  if [ ! -d "$home" ]; then die "no Herdr home at $home (open Herdr once, or set HERDR_APP_HOME)"; fi

  tmp=$(mktemp -d)
  trap 'restore_terminal; rm -rf "$tmp"' EXIT

  local src
  if [ -n "$SELF" ] && [ -f "$SELF" ]; then
    src=$(cd "$(dirname "$SELF")" && pwd)
  else
    src="$tmp/src"
    mkdir "$src"
    curl -fsSL "$TARBALL" | tar -xz -C "$src" --strip-components 1 || die "could not download $TARBALL"
  fi

  local files=() f
  while IFS= read -r f; do files+=("$f"); done < <(list_files "$src")
  if [ ${#files[@]} -eq 0 ]; then die "nothing to install in $src"; fi

  local layouts=("$src"/layouts/*.json)
  if [ ${#layouts[@]} -ne 1 ] || [ ! -f "${layouts[0]}" ]; then die "expected exactly one layout in layouts/"; fi
  local layout
  layout=$(basename "${layouts[0]}" .json)

  pick_json_tool
  local kind label default values desc
  if [ -n "$json_tool" ]; then
    while IFS=$US read -r key kind label default values desc; do
      opt_keys+=("$key")
      opt_kinds+=("$kind")
      opt_labels+=("$label")
      opt_defaults+=("$default")
      opt_values+=("$values")
      opt_descs+=("$desc")
    done < <(read_options "${layouts[0]}")
  fi

  # Not an option of the layout, but given and asked like one.
  local connected=none connect="" problem=""
  if [ -n "$json_tool" ] && [ -f "$src/$CONNECT" ]; then
    opt_keys+=(status_line)
    opt_kinds+=(switch)
    opt_labels+=("Claude Code's 5h and Week limits")
    opt_defaults+=(off)
    opt_values+=("on${RS}off")
    opt_descs+=("The Usage block gets them from Claude Code, which passes them to its status line command.\\nOn puts a script before that command in ${CLAUDE_CONFIG_DIR:-~/.claude}/settings.json. Your status line looks the same. If you have none, Claude Code stops showing some footer hints, such as ? for shortcuts.\\nThe script only keeps the limits in a file on this computer. uninstall.sh takes it out again. This one is not in Settings > Look.")
    connected=$(bash "$src/$CONNECT" check "$home" 2>"$tmp/connect.log") || problem=$(sed 's/^connect.sh: //' "$tmp/connect.log")
  fi

  local i j allowed
  if [ ${#flag_keys[@]} -gt 0 ] && [ -z "$json_tool" ]; then
    die "option flags need python3, node or jq; run it without them and choose the layout's options in Settings > Look"
  fi
  for ((i = 0; i < ${#flag_keys[@]}; i++)); do
    key=${flag_keys[i]}
    value=${flag_values[i]}
    j=$(option_index "$key") || die "no option --${key//_/-}; this layout has: $(option_flags)"
    IFS=$RS read -r -a allowed <<<"${opt_values[j]}"
    contains "$value" "${allowed[@]}" || die "--${key//_/-} $value: choose one of $(join ", " "${allowed[@]}")"
    chosen+=("$key" "${opt_kinds[j]}" "$value")
    if [ "$key" = status_line ]; then
      if [ "$value" = on ] && [ "$connected" = none ] && [ -z "$problem" ]; then
        problem="no Claude Code settings folder at ${CLAUDE_CONFIG_DIR:-~/.claude} (run Claude Code once, or set CLAUDE_CONFIG_DIR)"
      fi
      if [ -n "$problem" ]; then die "$problem; nothing was changed"; fi
    fi
  done

  printf '%s\n' "${files[@]}" >"$tmp/files"
  local conflicts=()
  while IFS= read -r f; do
    if [ -e "$home/$f" ] && ! cmp -s "$src/$f" "$home/$f"; then conflicts+=("$f"); fi
  done < <(unlisted)
  if [ ${#conflicts[@]} -gt 0 ]; then
    printf 'install.sh: these files are already in %s and this script did not install them:\n' "$home" >&2
    printf '  %s\n' "${conflicts[@]}" >&2
    die "nothing was changed; rename or remove them and run this again"
  fi

  local have_cli=0 mod
  if command -v herdr-app >/dev/null 2>&1; then
    have_cli=1
    mkdir "$tmp/check"
    for mod in "$src"/mods/*; do
      # Checked as a copy: herdr-app check writes jsconfig.json and gpui-kit.d.ts into the folder.
      cp -R "$mod" "$tmp/check/"
      mod=$(basename "$mod")
      if ! herdr-app check "$tmp/check/$mod" >"$tmp/check.log" 2>&1; then
        cat "$tmp/check.log" >&2
        die "the $mod mod does not pass \`herdr-app check\` on this Herdr; nothing was changed"
      fi
    done
  fi

  local settings="$home/settings.json"
  if [ "$yes" -eq 0 ] && [ ${#opt_keys[@]} -gt 0 ] && (exec 3<>/dev/tty) 2>/dev/null; then
    exec 3<>/dev/tty
    local number=0
    # A terminal that cannot move the cursor cannot redraw a list, so it gets typed questions.
    if [ -n "${TERM:-}" ] && [ "$TERM" != dumb ]; then
      if [ -f "$settings" ]; then
        while IFS=$US read -r key value; do
          j=$(option_index "$key") || continue
          IFS=$RS read -r -a allowed <<<"${opt_values[j]}"
          if contains "$value" "${allowed[@]}"; then opt_saved[j]=$value; fi
        done < <(read_saved "$settings" "$layout")
      fi
      listing=1
      # -echo: a key pressed while a list is being drawn would be printed into it.
      # -isig: while a list is being drawn Ctrl-C comes as a key, because bash 3.2 would put the signal off
      # until the Ctrl-C after it. While bash reads a key it turns signals back on, and Ctrl-C ends the script.
      tty_state=$(stty -g <&3 2>/dev/null) || tty_state=""
      if [ -n "$tty_state" ]; then stty -echo -isig <&3; fi
      printf '\033[?25l' >&3
      printf 'Options of the %s layout: move with ↑ and ↓, then press Enter. All of them are in Settings > Look later.\n' "$layout" >&3
    else
      printf 'Options of the %s layout. Enter leaves an option as it is; all of them are in Settings > Look later.\n' "$layout" >&3
    fi
    for ((i = 0; i < ${#opt_keys[@]}; i++)); do
      if contains "${opt_keys[i]}" ${flag_keys[@]+"${flag_keys[@]}"}; then continue; fi
      if [ "${opt_keys[i]}" = status_line ] && [ "$connected" != off ]; then continue; fi
      number=$((number + 1))
      if [ "$listing" -eq 1 ]; then choose "$i" "$number"; else ask "$i" "$number"; fi
    done
    restore_terminal
    printf '\n' >&3
    exec 3>&-
  fi

  local own=()
  for ((i = 0; i < ${#chosen[@]}; i += 3)); do
    if [ "${chosen[i]}" = status_line ]; then connect=${chosen[i + 2]}; else own+=("${chosen[@]:i:3}"); fi
  done
  chosen=(${own[@]+"${own[@]}"})

  if [ ${#chosen[@]} -gt 0 ]; then
    { if [ -f "$settings" ]; then cat "$settings"; else printf '{}\n'; fi; } |
      write_options "$layout" "${chosen[@]}" >"$tmp/settings.json" ||
      die "could not read $settings as JSON; nothing was changed"
  fi

  local stale=() dir=""
  if [ -f "$home/$MANIFEST" ]; then
    while IFS= read -r f; do stale+=("$f"); done < <(grep -Fxvf "$tmp/files" "$home/$MANIFEST")
  fi
  if [ ${#stale[@]} -gt 0 ]; then remove "${stale[@]}"; fi
  cp "$tmp/files" "$home/$MANIFEST"
  for f in "${files[@]}"; do
    if [ "${f%/*}" != "$dir" ]; then
      dir=${f%/*}
      mkdir -p "$home/$dir"
    fi
    cp "$src/$f" "$home/$f"
  done
  printf 'Installed %s files into %s\n' "${#files[@]}" "$home"

  local kept=""
  if [ ${#chosen[@]} -gt 0 ]; then
    if [ -f "$settings" ]; then
      cp "$settings" "$settings.bak"
      kept=" (as it was before: settings.json.bak)"
    fi
    # Herdr reads settings.json as soon as it changes, so it is replaced in one step.
    cp "$tmp/settings.json" "$settings.new"
    mv -f "$settings.new" "$settings"
    printf 'Saved your choices in settings.json%s\n' "$kept"
  elif [ -z "$json_tool" ] && [ "$yes" -eq 0 ]; then
    printf 'python3, node or jq was not found, so the options were not asked.\n'
  fi

  local unconnected=0
  if [ -n "$connect" ]; then
    bash "$home/$CONNECT" "$connect" || unconnected=1
  elif [ "$connected" = off ]; then
    printf "To show Claude Code's 5h and Week limits in the Usage block: bash %s on\n" "$home/$CONNECT"
  fi

  if [ "$have_cli" -eq 0 ]; then
    printf 'herdr-app is not on PATH, so the mods were not checked.\n'
  fi
  if [ "$have_cli" -eq 1 ] && herdr-app "do" layout.switch --name "$layout" >/dev/null 2>&1; then
    printf 'Herdr now shows the %s layout.\n' "$layout"
  else
    printf 'To see it, open Herdr and pick %s in Settings > Look.\n' "$layout"
  fi
  printf 'Change the options in Settings > Look. Remove everything with uninstall.sh.\n'
  if [ "$unconnected" -eq 1 ]; then die "Claude Code's status line is as it was (see above); everything else is installed"; fi
}

main "$@"
