// §5.10 — document checking (small hand-written JSON Schema checker) and migration.
// The schema below is an exact copy of schema/timingpad.schema.json
// (a unit test checks they match), embedded so it works from file://.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.schema = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  /* BEGIN-SCHEMA */
  const SCHEMA = {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://timingpad.local/schema/timingpad.schema.json",
    "title": "TimingPad document",
    "type": "object",
    "required": [
      "format",
      "version",
      "time",
      "signals"
    ],
    "properties": {
      "format": {
        "const": "timingpad"
      },
      "version": {
        "type": "integer",
        "minimum": 1
      },
      "meta": {
        "type": "object",
        "properties": {
          "title": {
            "type": "string"
          },
          "description": {
            "type": "string"
          },
          "created": {
            "type": "string"
          },
          "modified": {
            "type": "string"
          }
        }
      },
      "time": {
        "type": "object",
        "required": [
          "unit",
          "start",
          "step",
          "ticks"
        ],
        "properties": {
          "unit": {
            "enum": [
              "fs",
              "ps",
              "ns",
              "us",
              "ms",
              "s"
            ]
          },
          "start": {
            "type": "number"
          },
          "step": {
            "type": "number",
            "exclusiveMinimum": 0
          },
          "ticks": {
            "type": "integer",
            "minimum": 1,
            "maximum": 100000
          }
        }
      },
      "signals": {
        "type": "array",
        "maxItems": 500,
        "items": {
          "$ref": "#/$defs/signal"
        }
      },
      "groups": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/group"
        }
      },
      "gaps": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/gap"
        }
      },
      "annotations": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/annotation"
        }
      },
      "view": {
        "type": "object",
        "properties": {
          "tickWidth": {
            "type": "number",
            "minimum": 1
          },
          "rowHeight": {
            "type": "number",
            "minimum": 8
          },
          "gapWidth": {
            "type": "number",
            "minimum": 0
          },
          "showGrid": {
            "type": "boolean"
          },
          "showTimeAxis": {
            "type": "boolean"
          },
          "theme": {
            "enum": [
              "light",
              "dark"
            ]
          },
          "fontScale": {
            "type": "number",
            "minimum": 0.5,
            "maximum": 3
          }
        }
      }
    },
    "$defs": {
      "id": {
        "type": "string",
        "minLength": 1
      },
      "signal": {
        "type": "object",
        "required": [
          "id",
          "name",
          "kind"
        ],
        "properties": {
          "id": {
            "$ref": "#/$defs/id"
          },
          "name": {
            "type": "string"
          },
          "kind": {
            "enum": [
              "bit",
              "bus",
              "clock",
              "analog",
              "spacer"
            ]
          },
          "width": {
            "type": "integer",
            "minimum": 1,
            "maximum": 4096
          },
          "color": {
            "type": "string",
            "pattern": "^#[0-9a-fA-F]{3,8}$"
          },
          "radix": {
            "enum": [
              "bin",
              "oct",
              "dec",
              "hex",
              "sdec",
              "ascii",
              "label"
            ]
          },
          "group": {
            "type": [
              "string",
              "null"
            ]
          },
          "props": {
            "type": "object"
          },
          "gen": {
            "type": [
              "object",
              "null"
            ],
            "properties": {
              "type": {
                "type": "string"
              }
            }
          },
          "values": {
            "type": "array",
            "items": {
              "$ref": "#/$defs/valueEntry"
            }
          },
          "labels": {
            "type": "object"
          },
          "enum": {
            "type": [
              "object",
              "null"
            ]
          },
          "analog": {
            "type": "object",
            "properties": {
              "min": {
                "type": "number"
              },
              "max": {
                "type": "number"
              },
              "unit": {
                "type": "string"
              },
              "interp": {
                "enum": [
                  "linear",
                  "step",
                  "smooth"
                ]
              },
              "rowScale": {
                "type": "number",
                "minimum": 1
              }
            }
          }
        }
      },
      "valueEntry": {
        "type": "array",
        "minItems": 2,
        "maxItems": 2,
        "prefixItems": [
          {
            "type": "number",
            "minimum": 0
          },
          {
            "type": [
              "string",
              "number"
            ]
          }
        ]
      },
      "group": {
        "type": "object",
        "required": [
          "id",
          "name"
        ],
        "properties": {
          "id": {
            "$ref": "#/$defs/id"
          },
          "name": {
            "type": "string"
          },
          "collapsed": {
            "type": "boolean"
          },
          "color": {
            "type": [
              "string",
              "null"
            ]
          }
        }
      },
      "gap": {
        "type": "object",
        "required": [
          "id",
          "tick"
        ],
        "properties": {
          "id": {
            "$ref": "#/$defs/id"
          },
          "tick": {
            "type": "integer",
            "minimum": 1
          },
          "span": {
            "type": "integer",
            "minimum": 0
          },
          "label": {
            "type": "string"
          }
        }
      },
      "annotation": {
        "type": "object",
        "required": [
          "id",
          "type"
        ],
        "properties": {
          "id": {
            "$ref": "#/$defs/id"
          },
          "type": {
            "enum": [
              "node",
              "arrow",
              "marker",
              "text",
              "region"
            ]
          },
          "signal": {
            "type": "string"
          },
          "tick": {
            "type": "number"
          },
          "name": {
            "type": "string"
          },
          "from": {
            "type": [
              "string",
              "number"
            ]
          },
          "to": {
            "type": [
              "string",
              "number"
            ]
          },
          "style": {
            "enum": [
              "straight",
              "spline",
              "bracket"
            ]
          },
          "label": {
            "type": "string"
          },
          "text": {
            "type": "string"
          },
          "color": {
            "type": "string"
          }
        }
      }
    }
  };
  /* END-SCHEMA */

  const CURRENT_VERSION = 1;

  function typeOf(v) {
    if (v === null) return 'null';
    if (Array.isArray(v)) return 'array';
    if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
    return typeof v;
  }

  function typeMatches(v, t) {
    const actual = typeOf(v);
    if (t === 'number') return actual === 'number' || actual === 'integer';
    return actual === t;
  }

  function resolve(ref) {
    if (!ref.startsWith('#/')) throw new Error('Unsupported $ref ' + ref);
    return ref.slice(2).split('/').reduce((o, k) => o[k], SCHEMA);
  }

  /** Validates `v` against a JSON Schema subset. Pushes "path: message" errors. */
  function check(v, s, path, errors) {
    if (errors.length > 50) return;
    if (s.$ref) s = resolve(s.$ref);
    if (s.const !== undefined && v !== s.const) errors.push(path + ': must be ' + JSON.stringify(s.const));
    if (s.enum && !s.enum.includes(v)) errors.push(path + ': must be one of ' + s.enum.join(', '));
    if (s.type) {
      const types = Array.isArray(s.type) ? s.type : [s.type];
      if (!types.some((t) => typeMatches(v, t))) { errors.push(path + ': must be ' + types.join(' or ')); return; }
    }
    if (typeof v === 'number') {
      if (s.minimum !== undefined && v < s.minimum) errors.push(path + ': must be >= ' + s.minimum);
      if (s.maximum !== undefined && v > s.maximum) errors.push(path + ': must be <= ' + s.maximum);
      if (s.exclusiveMinimum !== undefined && v <= s.exclusiveMinimum) errors.push(path + ': must be > ' + s.exclusiveMinimum);
    }
    if (typeof v === 'string') {
      if (s.minLength !== undefined && v.length < s.minLength) errors.push(path + ': must not be empty');
      if (s.pattern && !new RegExp(s.pattern).test(v)) errors.push(path + ': bad format "' + v + '"');
    }
    if (Array.isArray(v)) {
      if (s.minItems !== undefined && v.length < s.minItems) errors.push(path + ': needs at least ' + s.minItems + ' items');
      if (s.maxItems !== undefined && v.length > s.maxItems) errors.push(path + ': at most ' + s.maxItems + ' items');
      v.forEach((item, i) => {
        const sub = s.prefixItems && i < s.prefixItems.length ? s.prefixItems[i] : s.items;
        if (sub) check(item, sub, path + '[' + i + ']', errors);
      });
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const k of s.required || []) if (!(k in v)) errors.push(path + ': missing "' + k + '"');
      // unknown properties are allowed and kept (§5.10)
      for (const k of Object.keys(s.properties || {})) if (k in v) check(v[k], s.properties[k], path + '.' + k, errors);
    }
  }

  /** Extra rules that JSON Schema cannot express (unique ids, sorted values). */
  function semantic(doc, errors) {
    const seen = new Set();
    for (const k of ['signals', 'gaps', 'groups', 'annotations']) {
      for (const o of doc[k] || []) {
        if (o && o.id) { if (seen.has(o.id)) errors.push(k + ': duplicate id "' + o.id + '"'); seen.add(o.id); }
      }
    }
    if (doc.time && doc.signals) {
      (doc.signals || []).forEach((s, i) => {
        if (s.kind === 'bus' && s.width !== undefined && s.width < 2) errors.push('signals[' + i + '].width: a bus needs width >= 2');
      });
    }
  }

  /** Returns { ok, errors }. */
  function validate(doc) {
    const errors = [];
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { ok: false, errors: ['Not a JSON object'] };
    check(doc, SCHEMA, '$', errors);
    if (!errors.length) semantic(doc, errors);
    return { ok: errors.length === 0, errors };
  }

  /**
   * Migrates older versions to CURRENT_VERSION (AC-8.2). Each step is a
   * function from version n to n+1. Unknown fields are kept.
   */
  const MIGRATIONS = {
    // 0: (doc) => { ...; doc.version = 1; return doc; },
    0: function (doc) { doc.version = 1; return doc; },
  };

  function migrate(doc) {
    const notes = [];
    if (typeof doc.version !== 'number') doc.version = 0;
    if (doc.version > CURRENT_VERSION) notes.push('File is from a newer TimingPad (version ' + doc.version + '); unknown fields are kept.');
    while (doc.version < CURRENT_VERSION) {
      const step = MIGRATIONS[doc.version];
      if (!step) throw new Error('Cannot migrate from version ' + doc.version);
      const from = doc.version;
      doc = step(doc);
      notes.push('Migrated from version ' + from + ' to ' + doc.version);
    }
    return { doc, notes };
  }

  /** Detects what kind of JSON this is: 'timingpad', 'wavedrom' or null (AC-8.4). */
  function detect(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (obj.format === 'timingpad') return 'timingpad';
    if (Array.isArray(obj.signal)) return 'wavedrom';
    return null;
  }

  return { SCHEMA, CURRENT_VERSION, validate, migrate, detect };
});
