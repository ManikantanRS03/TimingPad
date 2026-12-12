#!/bin/sh
# Dev helper: copies the app into the chromium snap's readable area and takes a
# headless screenshot. Usage: tools/snap.sh out.png [query] [WxH]
D=~/snap/chromium/common/tp
rm -rf "$D/app" && mkdir -p "$D/app"
cp -r index.html styles src vendor examples test "$D/app/" 2>/dev/null
/snap/bin/chromium --headless --disable-gpu --no-sandbox --allow-file-access-from-files \
  --window-size="${3:-1400,800}" --virtual-time-budget=4000 --enable-logging=stderr --v=0 \
  --screenshot="$D/shot.png" "file://$D/app/${4:-index.html}${2}" 2>&1 | grep -E "CONSOLE|Uncaught|Error" | head -20
cp "$D/shot.png" "$1"
