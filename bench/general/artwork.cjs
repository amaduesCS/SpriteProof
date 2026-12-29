'use strict';
// Use external PNG bytes unchanged. Build controlled translations in memory.
// Ground-truth pixel edges are derived independently, without either analyzer.
const fs = require('node:fs'),
  path = require('node:path');
const { header, decode, blit, frame } = require('../../cli/io.cjs');
const P = require('../../src/core.js');
const legacy = require('./rc1-analyze.cjs');
const { rng } = require('../tasks.cjs');
function png(file) {
  const buf = fs.readFileSync(file),
    { w, h } = header(buf),
    data = decode(buf);
  const name = path.basename(file);
  let end = w * h;
  while (end && !data[end * 4 - 1]) end--;
  return { name, w, h, data, sole: Math.ceil(end / w) };
}
function loadArt(dir) {
  return fs
    .readdirSync(dir)
    .sort()
    .filter((s) => s.endsWith('.png'))
    .map((s) => png(path.join(dir, s)));
}
const sources = loadArt(path.join(__dirname, 'art'));
const human = sources.filter((s) => /_(walk\d|idle)\.png$/.test(s.name) && !s.name.startsWith('alien'));
const creatures = sources.filter((s) =>
  /^(alienBlue_(walk[12]|front)|frog(_move)?|mouse|ladybug|slime\w+)\.png$/.test(s.name)
);
const pixel = loadArt(path.join(__dirname, '../../examples/Walk')).filter(
  (s) => !s.name.endsWith('04.png')
);
const banks = [human, creatures, pixel];
function place(art, gap, kind, id, base = 220) {
  const { w: sw, h: sh, data: src, sole } = art;
  const target = base - gap,
    x = 14,
    y = target - sole;
  if (y < 2) throw Error('Insufficient margin');
  const w = sw + 2 * x,
    h = kind === 'edge' ? target : base + 24;
  const rgba = Buffer.alloc(w * h * 4);
  if (kind !== 'blank') blit(src, sw, 0, 0, rgba, w, x, y, sw, Math.min(sh, h - y));
  const mark = (x, y, alpha) => rgba.set([54, 51, 65, alpha], (x + y * w) * 4);
  if (kind === 'dust') mark(6, target + 4, 255);
  if (kind === 'faint') for (let j = 0; j < 4; j++) mark((w / 2 + j) | 0, target, 35);
  if (kind === 'island')
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) mark(4 + j, target + i, 255);
  if (kind === 'shadow')
    for (let i = 0; i < 3; i++) for (let j = 0; j < 14; j++) mark(((w / 2) | 0) - 7 + j, target + i, 118);
  const f = frame(id, w, h, rgba);
  f.state = kind === 'air' ? 'air' : kind === 'review' ? 'review' : 'ground';
  f.manual = kind === 'manual';
  f.anchor = { x: 50 + Number(f.manual), y: base };
  return { f, target };
}
function layout(t, bank) {
  const random = rng(1979 + 7919 * t.key + 113 * bank);
  const truth = [],
    pool = banks[bank];
  const base = [156, 220, 122][bank];
  const gaps = [-15, -11, -9, -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 15];
  const actions = t.lengths.map((length, a) => {
    const frames = [];
    for (let j = 0; j < length; j++) {
      const gap = gaps[random(gaps.length)];
      const kind = ['air', 'manual', 'review', 'edge', 'dust', 'blank'][random(23)] || 'clean';
      const art = pool[(j + 3 * a + t.key) % pool.length];
      const { f, target } = place(art, gap, kind, 'pose_' + (j + 1) + '.png', base);
      const eligible = kind === 'clean' && gap !== 0;
      truth.push({
        key: a + 1 + '.' + (j + 1),
        kind,
        target,
        eligible,
        edit: eligible && t.want(a + 1, j + 1, gap, length),
      });
      frames.push(f);
    }
    return { name: t.labels[a], source: { type: 'sequence' }, frames };
  });
  const p = P.validate({ format: 'SpriteProof/1', name: t.id, base: { x: 50, y: base }, fps: 12, actions });
  return { p, truth };
}
function measure() {
  const byType = {};
  function check(type, f, expected) {
    const old = { ...f, info: legacy(f.data, f.w, f.h) };
    const totals = (byType[type] ??= { n: 0, targets: 0, rc1: 0, rc2: 0, wrongY: 0 });
    totals.n++;
    totals.targets += Number(expected !== null);
    for (const [k, g] of [
      ['rc1', old],
      ['rc2', f],
    ]) {
      if (!P.candidate(g)) continue;
      totals[k]++;
      if (k === 'rc2' && expected !== null && P.snap(g).anchor.y !== expected) totals.wrongY++;
    }
  }
  let rawEdges = 0;
  for (const src of sources) {
    const f = frame(src.name, src.w, src.h, src.data);
    if (f.info.edges.length) rawEdges++;
    check('unlabeled', f, null);
  }
  for (const art of banks.flat()) {
    for (const d of [-13, -6, -1, 1, 4, 9, 14]) {
      for (const type of [
        'clean',
        'manual',
        'review',
        'air',
        'edge',
        'blank',
        'dust',
        'faint',
        'island',
        'shadow',
      ]) {
        const { f, target } = place(art, d, type, art.name);
        check(type, f, type === 'clean' ? target : null);
      }
    }
  }
  return { raw: sources.length, rawEdges, banks: banks.map((a) => a.length), byType };
}
module.exports = { sources, banks, layout, place, measure };
if (require.main === module) console.log(JSON.stringify(measure(), null, 2));
