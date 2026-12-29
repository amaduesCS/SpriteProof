'use strict';
// Generate a portable offline inspector. All model text goes through
// textContent and script-delimiter escaping, never through HTML interpolation.
const fs = require('node:fs');
const path = require('node:path');
const [root, output] = process.argv.slice(2);
if (!output) throw Error('node bench/general/report.cjs FINAL_DIR NEW.html');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const json = (name) => JSON.parse(read(name));
const lines = (name) =>
  read(name)
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
const summary = json('results/summary.json');
if (
  summary.unique !== 120 ||
  summary.runs.qwen17?.protocol.rounds !== 3 ||
  summary.runs.qwen4?.protocol.rounds !== 1 ||
  summary.runs.qwen17.protocol.suite !== 'transfer' ||
  summary.runs.qwen4.protocol.suite !== 'transfer'
)
  throw Error('This report expects transfer runs named qwen17 (3 rounds) and qwen4 (1 round).');
const records = json('results/cases.json');
const selection = lines('results/frames.jsonl');
const raw = {};
for (const name of Object.keys(summary.runs)) {
  for (const row of lines('runs/' + name + '/responses.jsonl')) {
    raw[name + '/' + row.id + '/' + row.round] = row.reply?.text ?? '[No reply]';
  }
}
const payload = JSON.stringify({ summary, records, selection, raw }).replaceAll('<', '\\u003c');
const art = ['robot_walk3', 'femaleAdventurer_walk4', 'alienBlue_walk1']
  .map((name) => {
    const src = fs.readFileSync(path.join(__dirname, 'art', name + '.png')).toString('base64');
    return '<img alt="" src="data:image/png;base64,' + src + '">';
  })
  .join('');
const template = fs.readFileSync(path.join(__dirname, 'view.html'), 'utf8');
fs.writeFileSync(
  output,
  template.replace('ART_PLACEHOLDER', () => art).replace('REPORT_PAYLOAD', () => payload),
  { flag: 'wx' }
);
