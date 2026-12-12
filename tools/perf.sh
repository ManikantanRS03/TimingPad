#!/bin/sh
# Wall-clock performance check (§3.4, AC-10.2) using Chrome log timestamps.
cd "$(dirname "$0")/.." || exit 1
D=~/snap/chromium/common/tp
rm -rf "$D/app" && mkdir -p "$D/app"
cp -r index.html styles src vendor examples test "$D/app/" 2>/dev/null
${CHROME:-/snap/bin/chromium} --headless --disable-gpu --no-sandbox --allow-file-access-from-files \
  --virtual-time-budget=20000 --enable-logging=stderr --v=0 --dump-dom "file://$D/app/test/e2e/perf.html" 2>&1 >/dev/null \
  | grep 'PERF' | python3 -c '
import sys, re
ev = []
for line in sys.stdin:
    m = re.search(r"\d{4}/(\d\d)(\d\d)(\d\d)\.(\d{6}).*PERF ([\w-]+)", line)
    if m: ev.append((int(m[1])*3600 + int(m[2])*60 + int(m[3]) + int(m[4]) / 1e6, m[5]))
def spans(name):
    out, start = [], None
    for t, e in ev:
        if e == name + "-begin": start = t
        if e == name + "-end" and start is not None: out.append((t - start) * 1000); start = None
    return out
r = sorted(spans("render")); p = spans("png")
print("full render 100 signals x 2000 ticks: median %.0f ms (runs: %s)" % (r[len(r)//2], ", ".join("%.0f" % x for x in r)) if r else "no render data")
print("PNG 2x export 100 x 500: %.0f ms" % p[0] if p else "no png data")
'
