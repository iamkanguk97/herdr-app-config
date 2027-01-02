#!/bin/sh
# Goes before the status line command in Claude Code's settings (see "Usage" in the README):
# passes on what Claude Code sends, and keeps the plan limits in it for the usage mod.

export LC_ALL=C

input=$(cat)
# In a shell of its own, because the next command may end without reading: that would end this script too,
# or leave the text in bash's buffer to turn up in the next output.
(printf '%s\n' "$input") 2>/dev/null

line=$(printf '%s' "$input" | tr '\n' ' ')
# The last match of $1's group. A quote inside a JSON string is written \", so text cannot pass for a key.
find_one() { printf '%s\n' "$line" | sed -nE "s/^.*$1.*\$/\\1/p"; }

session=$(find_one '"session_id" *: *"([0-9A-Za-z_-]+)"')
limits=$(find_one '"rate_limits" *: *(\{([^{}]|\{[^{}]*\})+\})')
if [ -z "$session" ] || [ -z "$limits" ] || [ -z "${HOME:-}" ]; then exit 0; fi
spent=$(find_one '"total_api_duration_ms" *: *([0-9.]+)')

dir="$HOME/.cache/herdr-app-config"
file="$dir/claude-$session.json"
# An idle session draws its status line too, with the limits of its last answer. The time spent on
# answers tells the two apart, so the file's own time stays the time of that answer.
case "$(cat "$file" 2>/dev/null)" in "{\"spent\":$spent,"*) exit 0 ;; esac

mkdir -p "$dir" 2>/dev/null || exit 0
new="$file.$$"
if printf '{"spent":%s,"rate_limits":%s}\n' "${spent:-null}" "$limits" 2>/dev/null >"$new"; then
  # A session without a file may have been idle for hours, so its limits are as old as its conversation.
  # A new session has no conversation yet, and limits that Claude Code asked for when it started.
  transcript=$(find_one '"transcript_path" *: *"([^"\\]+)"')
  if [ ! -f "$file" ] && [ -f "$transcript" ]; then touch -r "$transcript" "$new"; fi
  mv -f "$new" "$file"
fi
find "$dir" -name 'claude-*' -type f -mtime +1 -exec rm -f {} + 2>/dev/null
exit 0
