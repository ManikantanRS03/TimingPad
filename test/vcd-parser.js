// Minimal VCD reader for tests (§9.5): header vars, timescale and value changes.
function parseVcd(text) {
  const tokens = text.split(/\s+/).filter(Boolean);
  const vars = [];
  const changes = new Map(); // id -> [[time, value]]
  let timescaleFs = 1;
  const UNIT = { fs: 1, ps: 1e3, ns: 1e6, us: 1e9, ms: 1e12, s: 1e15 };
  let i = 0, time = 0, inDefs = true;
  const add = (id, v) => { if (!changes.has(id)) changes.set(id, []); changes.get(id).push([time, v]); };
  while (i < tokens.length) {
    const t = tokens[i];
    if (inDefs) {
      if (t === '$timescale') {
        let s = tokens[++i];
        if (/^\d+$/.test(s)) s += tokens[++i];
        const m = /^(\d+)(fs|ps|ns|us|ms|s)$/.exec(s);
        timescaleFs = +m[1] * UNIT[m[2]];
        while (tokens[i] !== '$end') i++;
      } else if (t === '$var') {
        const type = tokens[i + 1], width = +tokens[i + 2], id = tokens[i + 3];
        const ref = [];
        i += 4;
        while (tokens[i] !== '$end') ref.push(tokens[i++]);
        vars.push({ type, width, id, ref: ref.join(' ') });
      } else if (t === '$enddefinitions') { inDefs = false; i++; }
      else if (t.startsWith('$')) { while (tokens[i] !== '$end') i++; }
      i++;
      continue;
    }
    if (t === '$comment') { while (tokens[i] !== '$end') i++; i++; continue; }
    if (t === '$dumpvars' || t === '$end') { i++; continue; }
    if (t[0] === '#') { time = +t.slice(1); i++; continue; }
    if (t[0] === 'b' || t[0] === 'B' || t[0] === 'r' || t[0] === 'R') { add(tokens[i + 1], t.slice(1)); i += 2; continue; }
    add(t.slice(1), t[0]);
    i++;
  }
  function valueAt(id, tm) {
    const list = changes.get(id) || [];
    let v;
    for (const [ct, cv] of list) { if (ct <= tm) v = cv; else break; }
    return v;
  }
  return { vars, changes, timescaleFs, valueAt };
}
module.exports = { parseVcd };
