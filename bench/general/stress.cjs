'use strict';
// Additional perturbations fixed after RC2 was frozen. Measure both the cost
// of accepting a false bottom and the cost of rejecting a valid faint sprite.
const { banks, place, sources } = require('./artwork.cjs');
const P = require('../../src/core.js');
const legacy = require('./rc1-analyze.cjs');
function stress(novel = false) {
  const cases = [];
  // The last bank is a silhouette probe only. It includes jump poses, not
  // ground-truth examples of planted feet. Test the air veto independently.
  const pool = novel ? [...banks, sources.filter((s) => !banks.flat().includes(s))] : banks;
  for (const [bank, list] of pool.entries()) {
    for (const art of list) {
      const { f, target } = place(art, novel ? -7 : 12, 'clean', art.name);
      // Keep the full 23-row wedge inside the synthetic test canvas even
      // with a negative gap. Padding has no effect on the source position.
      if (novel) {
        f.data = Buffer.concat([f.data, Buffer.alloc(f.w * 4 * 12)]);
        f.h += 12;
      }
      const { w, h } = f;
      const x0 = Array.from({ length: w }, (_, i) => i).find(
        (x) => f.data[4 * ((target - 1) * w + x) + 3] >= 96
      );
      const contact = x0 ?? Math.floor(w / 2);
      function score(type, depth, alpha, data, expected) {
        const row = { bank, name: art.name, type, depth, alpha, expected };
        for (const [key, fn] of [
          ['rc1', legacy],
          ['rc3', P.analyze],
        ]) {
          const sprite = { ...f, data, info: fn(data, w, h) };
          row[key] = P.candidate(sprite) ? P.snap(sprite).anchor.y - target : null;
        }
        cases.push(row);
      }
      // Detach horizontally, but use every row under the character. These
      // islands fool detectors which only search for completely blank rows.
      function add(x, width, depth, alpha) {
        const data = Buffer.from(f.data);
        for (let i = 0; i < depth; i++)
          for (let j = 0; j < width; j++) data.set([40, 80, 90, alpha], 4 * (x + j + w * (target + i)));
        return data;
      }
      if (novel) {
        // Sloping detached wedges and tapering, non-rectangular shadows.
        // Different opacity, depth, placement and gap sign from the first suite.
        for (const d of [2, 5, 10, 14, 19, 23]) {
          const data = Buffer.from(f.data);
          for (let i = 0; i < d; i++)
            for (let j = 0; j < 2 + (i % 3); j++)
              data.set([71, 54, 71, 247], 4 * (w - 12 + Math.floor(i / 5) + j + w * (target + i)));
          score('wedge', d, 247, data, 'hold');
        }
        for (const a of [98, 143, 176, 204, 224, 252])
          for (const d of [1, 2, 4, 7]) {
            const data = Buffer.from(f.data);
            for (let i = 0; i < d; i++) {
              const span = 10 - Math.floor((7 * i) / d);
              for (let j = -span; j <= span; j++)
                data.set([35, 51, 42, a - Math.abs(j) * 3], 4 * (contact + j + w * (target + i)));
            }
            score('tapered', d, a, data, 'hold');
          }
        for (const a of [110, 140, 166, 187, 201, 239, 255]) {
          const data = Buffer.from(f.data);
          for (let k = 3; k < data.length; k += 4) data[k] = Math.round((data[k] * a) / 255);
          score('faded', 0, a, data, 'align');
        }
        f.state = 'air';
        score('air', 0, 255, f.data, 'hold');
        continue;
      }
      for (let d = 1; d <= 9; d++) score('island', d, 255, add(3, 2 + (d % 5), d, 255), 'hold');
      for (const a of [80, 104, 135, 155, 180, 210])
        for (const d of [1, 2, 3, 4, 5, 6]) score('contact_shadow', d, a, add(contact - 3, 7, d, a), 'hold');
      for (const a of [128, 153, 191, 230, 255]) {
        const data = Buffer.from(f.data);
        for (let k = 3; k < data.length; k += 4) data[k] = Math.ceil((data[k] * a) / 255);
        score('opacity', 0, a, data, 'align');
      }
    }
  }
  function summarize(rows) {
    const key = rows[0].expected === 'hold' ? null : 0;
    return {
      n: rows.length,
      expected: rows[0].expected,
      ...Object.fromEntries(['rc1', 'rc3'].map((id) => [id, rows.filter((r) => r[id] === key).length])),
    };
  }
  const byType = {},
    slices = {};
  for (const type of new Set(cases.map((r) => r.type))) {
    const rows = cases.filter((row) => row.type === type);
    byType[type] = summarize(rows);
    const field = ['island', 'wedge'].includes(type) ? 'depth' : 'alpha';
    for (const v of new Set(rows.map((r) => r[field])))
      slices[type + '_' + v] = summarize(rows.filter((r) => r[field] === v));
  }
  const byBank = pool.map((_, i) =>
    Object.fromEntries(
      Object.keys(byType).map((type) => [
        type,
        summarize(cases.filter((r) => r.bank === i && r.type === type)),
      ])
    )
  );
  return { n: cases.length, byType, slices, byBank, cases };
}
module.exports = { stress };
if (require.main === module) {
  const { cases, ...stats } = stress();
  console.log(JSON.stringify(stats, null, 2));
}
