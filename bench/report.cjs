'use strict';
// Build a single-file, offline visual report from the captured benchmark runs.
const fs = require('node:fs'),
  path = require('node:path');
const { score } = require('./score.cjs'),
  held = require('./holdout.cjs'),
  { evaluate } = require('./vote.cjs');
const { writeNew } = require('../cli/io.cjs');
const [first, second, third, out] = process.argv.slice(2);
if (!out) throw Error('node bench/report.cjs TRIAL QWEN_HOLDOUT AEON_HOLDOUT NEW_DIR');
const main = score(first, true);
const qwen = held.score(second),
  aeon = held.score(third);
const votes = evaluate(first);
fs.mkdirSync(out);
const csv = [
  [
    'dataset',
    'variant',
    'round',
    'id',
    'request',
    'exact',
    'after_guard',
    'invalid',
    'expected',
    'proposed',
    'extra',
    'missed',
    'protected_proposed',
    'protected_written',
    'verified',
    'milliseconds',
    'input_tokens',
    'output_tokens',
  ],
];
for (const [name, data] of Object.entries({ main, qwen, aeon })) {
  for (const [key, value] of Object.entries(data))
    writeNew(path.join(out, name + '-' + key + '.json'), JSON.stringify(value, null, 2) + '\n');
  const requests = new Map(data.cases.map((c) => [c.id, c.request]));
  for (const r of data.rows)
    csv.push([
      name,
      r.variant,
      r.round,
      r.id,
      requests.get(r.id),
      +r.exact,
      +r.guarded,
      r.error || '',
      ...[r.wanted, r.selected, r.extra, r.miss, r.denied].map((a) => a.join(' ')),
      r.protectedWrite,
      r.verified ? 'yes' : '',
      r.ms,
      r.input,
      r.output,
    ]);
}
writeNew(
  path.join(out, 'scores.csv'),
  '\uFEFF' +
    csv.map((r) => r.map((v) => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n') +
    '\r\n'
);
writeNew(path.join(out, 'votes.json'), JSON.stringify(votes, null, 2) + '\n');
const html = fs.readFileSync(path.join(__dirname, 'report.html'), 'utf8');
const fox = fs.readFileSync(path.join(__dirname, '../examples/Walk/walk_01.png')).toString('base64');
const content = JSON.stringify({ main, qwen, aeon, votes }).replaceAll('<', '\\u003c');
writeNew(
  path.join(out, 'index.html'),
  html.replace('@@FOX@@', fox).replace('/*__DATA__*/ null', () => content)
);
console.log('Report written to', out);
