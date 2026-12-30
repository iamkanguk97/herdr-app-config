#!/usr/bin/env bash
# notifier.sh <folder> [Herdr.app]: makes <folder>/Herdr.app and prints "built", or nothing when it is up to date.
# macOS shows a notification under the name and logo of the app that sent it, so a small app has to carry Herdr's.
# It is made on this computer because the logo is Herdr's, not this repository's to hand out.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
dir=$1
herdr=${2:-$(osascript -e 'POSIX path of (path to application id "dev.herdr.app")')}
logo=$(plutil -extract CFBundleIconFile raw -o - "$herdr/Contents/Info.plist")
logo="$herdr/Contents/Resources/${logo%.icns}.icns"

sum=$(cat "$here/notifier.sh" "$here/notifier.applescript" "$logo" | cksum)
if [ -d "$dir/Herdr.app" ] && [ "$(cat "$dir/Herdr.app.sum" 2>/dev/null)" = "$sum" ]; then exit 0; fi

mkdir -p "$dir"
tmp=$(mktemp -d "$dir/.build.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
app="$tmp/Herdr.app"
info="$app/Contents/Info.plist"
osacompile -o "$app" "$here/notifier.applescript"
cp "$logo" "$app/Contents/Resources/applet.icns"
# The applet's own icon is also in Assets.car, which would win over applet.icns.
rm -f "$app/Contents/Resources/Assets.car"
plutil -remove CFBundleIconName "$info" 2>/dev/null || true
plutil -replace CFBundleIdentifier -string herdr-app-config.notifier "$info"
plutil -replace CFBundleName -string Herdr "$info"
plutil -replace LSUIElement -bool true "$info"
codesign --force --sign - "$app"

rm -rf "$dir/Herdr.app"
mv "$app" "$dir/Herdr.app"
printf '%s\n' "$sum" >"$dir/Herdr.app.sum"
echo built
