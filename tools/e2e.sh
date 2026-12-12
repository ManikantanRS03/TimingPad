#!/bin/sh
# Runs test/e2e/smoke.html in headless Chromium (snap) and prints the result JSON.
cd "$(dirname "$0")/.." || exit 1
D=~/snap/chromium/common/tp
rm -rf "$D/app" && mkdir -p "$D/app"
cp -r index.html styles src vendor examples test "$D/app/" 2>/dev/null
CH=${CHROME:-/snap/bin/chromium}
"$CH" --headless --disable-gpu --no-sandbox --allow-file-access-from-files \
  --virtual-time-budget=${BUDGET:-30000} --window-size=1500,900 --dump-dom "file://$D/app/test/e2e/smoke.html" 2>/dev/null \
  | python3 -c 'import sys,re,html; m=re.search(r"<pre id=\"result\">(.*?)</pre>", sys.stdin.read(), re.S); print(html.unescape(m.group(1)) if m else "no result")'
