'use strict';
// Frozen v0.3.0-rc.1 alpha analysis for offline, paired regression checks.
const { dimensions } = require('../../src/core.js');
const fail = (code) => {
  throw Error(code);
};
function analyze(rgba, w, h) {
  dimensions(w, h);
  if (rgba.length !== w * h * 4) fail('image');
  let left = w,
    top = h,
    right = 0,
    bottom = 0,
    count = 0,
    hash = 2166136261;
  const rows = new Uint32Array(h);
  for (let i = 0; i < rgba.length; i += 4) {
    for (let c = 0; c < 4; c++) hash = Math.imul(hash ^ rgba[i + c], 16777619);
    const alpha = rgba[i + 3];
    if (!alpha) continue;
    const x = (i / 4) % w,
      y = Math.floor(i / 4 / w);
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = y + 1;
    count++;
    if (alpha >= 96) rows[y]++;
  }
  const fingerprint = (hash >>> 0).toString(16).padStart(8, '0');
  if (!count) return { bounds: null, edges: [], uncertain: true, fingerprint };
  const bounds = { left, top, right, bottom };
  const edges = ['left', 'top', 'right', 'bottom'].filter(
    (_, i) => [left, top, w - right, h - bottom][i] <= 1
  );
  // Isolated dust, weak/shadow-like contact, multiple floating islands and
  // possible source clipping need human inspection. Never infer contact.
  let separated = false;
  for (let y = top + 1; y < bottom - 1; y++) if (!rows[y]) separated = true;
  const sole = rows[bottom - 1];
  const uncertain =
    !!edges.length ||
    sole < 2 ||
    sole > (right - left) * 0.85 ||
    separated ||
    !rows[bottom - 2] ||
    count < 12;
  return { bounds, edges, uncertain, fingerprint };
}
module.exports = analyze;
