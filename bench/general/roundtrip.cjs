'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const { decision, readRun } = require('./score.cjs');
const { layout } = require('./artwork.cjs');
const { requests } = require('./requests.cjs');
const { transfer } = require('./transfer.cjs');
const { fresh } = require('./fresh.cjs');
const { prepare, replay } = require('../../cli/planner.cjs');
const { save, load } = require('../../cli/input.cjs');
const { publish, verify } = require('../../cli/atlas.cjs');
const P = require('../../src/core.js');
// Choose the first non-empty plan in ID order (one local and one fallback
// per run). Never condition on whether the selected frames match the task.
function main(input, destination) {
  const tasks = new Map([...requests(), ...fresh(), ...transfer()].map((t) => [t.id, t]));
  const results = [];
  for (const name of fs.readdirSync(path.join(input, 'runs')).sort()) {
    const { rows } = readRun(path.join(input, 'runs', name));
    rows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.round - b.round));
    for (const model of [false, true]) {
      for (const row of rows) {
        const t = tasks.get(row.id),
          dec = decision(t, row);
        if (!dec.small || dec.fallback !== model || !dec.small.filter?.include.length) continue;
        const tests = [];
        for (let bank = 0; bank < 3; bank++) {
          const { p, truth } = layout(t, bank);
          const { plan } = prepare(p, t.request, dec.small.filter);
          if (!plan.changes.length) break;
          const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spriteproof-transfer-'));
          try {
            const first = path.join(tmp, 'source.spriteproof.json'),
              last = path.join(tmp, 'result.spriteproof.json'),
              out = path.join(tmp, 'atlas');
            save(p, first);
            const { project } = replay(load(first), JSON.parse(JSON.stringify(plan)));
            save(project, last);
            const restored = load(last);
            const before = P.frames(p),
              after = P.frames(restored);
            assert.equal(before.length, after.length);
            const exact = after.every(
              (f, i) => f.anchor.y === (truth[i].edit ? truth[i].target : before[i].anchor.y)
            );
            assert.equal(prepare(restored, t.request, dec.small.filter).plan.changes.length, 0);
            publish(restored, out, 'atlas');
            const { verification, issues } = verify(out, {}, project);
            assert(
              verification.ok && verification.against && verification.integrity === 'checked',
              JSON.stringify(issues)
            );
            tests.push({
              name,
              id: t.id,
              round: row.round,
              route: dec.small.route,
              bank,
              frames: after.length,
              changes: plan.changes.length,
              exact,
              verification,
            });
          } finally {
            fs.rmSync(tmp, { recursive: true, force: true });
          }
        }
        if (tests.length === 3) {
          results.push(...tests);
          break;
        }
      }
    }
    console.log(name, results.length);
  }
  fs.writeFileSync(destination, JSON.stringify(results, null, 2) + '\n', { flag: 'wx' });
}
if (require.main === module) main(...process.argv.slice(2));
