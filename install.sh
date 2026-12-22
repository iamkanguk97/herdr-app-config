#!/usr/bin/env bash
set -euo pipefail

TARBALL="${HERDR_APP_CONFIG_TARBALL:-https://github.com/iamkanguk97/herdr-app-config/archive/refs/heads/main.tar.gz}"
MANIFEST=".herdr-app-config.files"
# Empty when the script is piped into bash. Read here: inside a function bash 5 reports "bash".
SELF="${BASH_SOURCE[0]:-}"
US=$'\x1f'
RS=$'\x1e'
NL=$'\n'

home=""
tmp=""
json_tool=""
opt_keys=() opt_kinds=() opt_labels=() opt_defaults=() opt_values=() opt_descs=()
chosen=()

usage() {
  cat <<'EOF'
Usage: install.sh [--yes] [--<option> <value> ...]

Copies layouts/, mods/ and themes/ into the Herdr home (HERDR_APP_HOME, else
~/.config/herdr-app). Files it did not install are never overwritten; running
it again updates the files it installed.

  -y, --yes            ask nothing and leave the options as they are
  --<option> <value>   set an option of the layout, for example
                       --season winter --effects light --season-colors off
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

# Asks option $1 on the terminal open as fd 3. An empty answer leaves the option as it is.
ask() {
  local i=$1 allowed answer
  IFS=$RS read -r -a allowed <<<"${opt_values[i]}"
  printf '\n%s\n' "${opt_labels[i]}" >&3
  if [ -n "${opt_descs[i]}" ]; then printf '  %s\n' "${opt_descs[i]//\\n/$NL  }" >&3; fi
  while :; do
    printf '  %s (default %s): ' "$(join " / " "${allowed[@]}")" "${opt_defaults[i]}" >&3
    IFS= read -r answer <&3 || return 0
    if [ -z "$answer" ]; then return 0; fi
    if contains "$answer" "${allowed[@]}"; then
      chosen+=("${opt_keys[i]}" "${opt_kinds[i]}" "$answer")
      return 0
    fi
    printf '  "%s" is not one of them.\n' "$answer" >&3
  done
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
  trap 'rm -rf "$tmp"' EXIT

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

  local i j allowed
  if [ ${#flag_keys[@]} -gt 0 ] && [ -z "$json_tool" ]; then
    die "setting options needs python3, node or jq; run it without option flags and choose in Settings > Look"
  fi
  for ((i = 0; i < ${#flag_keys[@]}; i++)); do
    key=${flag_keys[i]}
    value=${flag_values[i]}
    j=$(option_index "$key") || die "no option --${key//_/-}; this layout has: $(option_flags)"
    IFS=$RS read -r -a allowed <<<"${opt_values[j]}"
    contains "$value" "${allowed[@]}" || die "--${key//_/-} $value: choose one of $(join ", " "${allowed[@]}")"
    chosen+=("$key" "${opt_kinds[j]}" "$value")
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

  if [ "$yes" -eq 0 ] && [ ${#opt_keys[@]} -gt 0 ] && (exec 3<>/dev/tty) 2>/dev/null; then
    exec 3<>/dev/tty
    printf 'Options of the %s layout. Enter leaves an option as it is; all of them are in Settings > Look later.\n' "$layout" >&3
    for ((i = 0; i < ${#opt_keys[@]}; i++)); do
      contains "${opt_keys[i]}" ${flag_keys[@]+"${flag_keys[@]}"} || ask "$i"
    done
    printf '\n' >&3
    exec 3>&-
  fi

  local settings="$home/settings.json"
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

  if [ "$have_cli" -eq 0 ]; then
    printf 'herdr-app is not on PATH, so the mods were not checked.\n'
  fi
  if [ "$have_cli" -eq 1 ] && herdr-app "do" layout.switch --name "$layout" >/dev/null 2>&1; then
    printf 'Herdr now shows the %s layout.\n' "$layout"
  else
    printf 'To see it, open Herdr and pick %s in Settings > Look.\n' "$layout"
  fi
  printf 'Change the options in Settings > Look. Remove everything with uninstall.sh.\n'
}

main "$@"
