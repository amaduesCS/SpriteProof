'use strict';
// Paired offline replay. No network access, no serving provider required.
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const { jobs, hash } = require('./collect.cjs');
const { rng } = require('../tasks.cjs');
const { requests, metadata } = require('./requests.cjs');
const { fresh } = require('./fresh.cjs');
const { layout, measure } = require('./artwork.cjs');
const { stress } = require('./stress.cjs');
const legacy = require('./rc1-analyze.cjs');
const P = require('../../src/core.js');
const { align } = require('../../cli/report.cjs');
const scope = require('../../cli/scope.cjs');
const intent = require('../../cli/intent.cjs');
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const sum = (rows, fn) => rows.reduce((n, r) => n + Number(fn(r)), 0);
const { transfer } = require('./transfer.cjs');
const direction = require('../../cli/small.cjs');
const arms = ['rc1', 'local', 'hybrid', 'small'];
const pct = (n) => Number((100 * n).toFixed(2));
const groupBy = (rows, fn) => {
  const result = new Map();
  for (const r of rows) {
    const k = fn(r);
    if (!result.has(k)) result.set(k, []);
    result.get(k).push(r);
  }
  return result;
};
function summary(rows) {
  const result = {
    n: rows.length,
    localDecisions: sum(rows, (r) => r.route === 'local'),
    veto: sum(rows, (r) => r.route === 'review'),
    fallback: sum(rows, (r) => r.fallback),
    directionCalls: sum(rows, (r) => r.called),
    wanted: sum(rows, (r) => r.wanted),
    frames: sum(rows, (r) => r.frames),
  };
  for (const key of arms) {
    if (!rows[0]?.[key]) continue;
    const count = (fn) => sum(rows, (r) => fn(r[key]));
    result[key] = {
      correct: count((x) => x.ok),
      invalid: count((x) => !!x.error),
      overCases: count((x) => x.extra > 0),
      extra: count((x) => x.extra),
      miss: count((x) => x.miss),
      protectedWrites: count((x) => x.protectedWrites),
    };
  }
  return result;
}
function compare(rows, base, variant) {
  const byId = [...groupBy(rows, (r) => r.id).values()];
  const diff = byId.map((rr) => sum(rr, (r) => Number(r[variant].ok) - Number(r[base].ok)) / rr.length);
  assert(byId.every((g) => g.length === byId[0].length));
  const random = rng(72981);
  const boot = Array.from(
    { length: 10000 },
    () => sum(diff, () => diff[random(diff.length)]) / diff.length
  ).sort((a, b) => a - b);
  return {
    deltaPP: pct(sum(diff, (x) => x) / diff.length),
    ci95: [pct(boot[249]), pct(boot[9749])],
    wins: sum(rows, (r) => r[variant].ok && !r[base].ok),
    losses: sum(rows, (r) => !r[variant].ok && r[base].ok),
  };
}
function stats(rows) {
  if (!rows.length) return null;
  const out = summary(rows);
  const byId = [...groupBy(rows, (r) => r.id).values()];
  return {
    ...out,
    distinct: byId.length,
    hybridVsRc1: compare(rows, 'rc1', 'hybrid'),
    ...(out.small
      ? {
          smallVsRc1: compare(rows, 'rc1', 'small'),
          smallVsLocal: compare(rows, 'local', 'small'),
          smallVsHybrid: compare(rows, 'hybrid', 'small'),
        }
      : {}),
    allPass: Object.fromEntries(
      arms.filter((k) => out[k]).map((key) => [key, sum(byId, (g) => g.every((r) => r[key].ok))])
    ),
  };
}
function readRun(dir) {
  const protocol = json(path.join(dir, 'protocol.json'));
  const { suite, rounds, total, promptSet } = protocol;
  const expected = jobs(suite, rounds);
  assert.equal(total, expected.length);
  assert.equal(hash(JSON.stringify(expected.map((r) => r.digest))), promptSet);
  const map = new Map(expected.map((j) => [j.id + '#' + j.round, j.digest]));
  const buf = fs.readFileSync(path.join(dir, 'responses.jsonl'), 'utf8');
  const rows = buf
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s));
  for (const row of rows) {
    const key = row.id + '#' + row.round;
    assert(map.has(key), 'Unknown or duplicate row ' + key);
    assert.equal(row.digest, map.get(key));
    map.delete(key);
    assert(row.reply || row.faults.length);
  }
  assert.equal(map.size, 0, 'Incomplete run ' + dir);
  const models = [...new Set(rows.flatMap((r) => (r.reply ? [r.reply.model] : [])))];
  assert(models.length <= 1, 'Changed model in ' + dir);
  const ordered = new Map(rows.map((r) => [r.id + '#' + r.round, r]));
  const trials = expected
    .filter((j) => !j.id.endsWith('#direction'))
    .map(({ id, round }) => ({
      ...ordered.get(id + '#' + round),
      direction: ordered.get(id + '#direction#' + round),
    }));
  return { protocol, model: models[0] || protocol.requestedModel, sha256: hash(buf), rows: trials };
}
function decision(t, row) {
  const p = metadata(t);
  const matched = intent.resolve(p, t.request);
  function parse(strict) {
    if (!row.reply) return { error: 'NO_REPLY', route: 'unavailable' };
    try {
      return strict
        ? { filter: scope.interpret(p, row.reply), route: 'model' }
        : intent.readFilter(p, row.reply);
    } catch (e) {
      if (!['MODEL_STOP', 'MODEL_JSON', 'SCOPE'].includes(e.code)) throw e;
      return { error: e.code, route: 'invalid' };
    }
  }
  const review = { route: 'review', reason: 'no_match', filter: { include: [], exclude: [] } };
  const result = {
    rc1: parse(true),
    local: matched || review,
    hybrid: matched || parse(false),
    fallback: !matched,
  };
  if (t.id.startsWith('transfer-')) {
    const offer = !matched && direction.offer(p, t.request);
    assert.equal(!!offer, !!row.direction);
    result.small = result.local;
    if (offer) {
      const reply = row.direction.reply;
      if (!reply) result.small = { error: 'NO_REPLY', route: 'unavailable' };
      else
        try {
          result.small = direction.choose(offer, reply);
        } catch (e) {
          if (!['MODEL_STOP', 'MODEL_JSON'].includes(e.code)) throw e;
          result.small = { error: e.code, route: 'invalid' };
        }
    }
  }
  return result;
}
function record(t, row, run) {
  const { id, group, language, request, labels, lengths } = t;
  const dec = decision(t, row);
  const data = {
    run,
    id,
    round: row.round,
    group,
    language,
    request,
    labels,
    lengths,
    route: dec.hybrid.route,
    called: !!row.direction,
    smallRoute: dec.small?.route || '',
    fallback: dec.fallback,
    reason: dec.small?.reason || dec.hybrid.reason || '',
    faults: [...row.faults, ...(row.direction?.faults || [])],
    received: !!row.reply,
    missingDirection: !!row.direction && !row.direction.reply,
    frames: 0,
    wanted: 0,
  };
  for (const key of arms)
    if (dec[key])
      data[key] = {
        ok: !dec[key].error,
        error: dec[key].error || '',
        miss: 0,
        extra: 0,
        protectedWrites: 0,
        firstDiff: '',
      };
  return { dec, data };
}
function replay(t, entries, counts, frameLog) {
  for (let bank = 0; bank < 3; bank++) {
    const { p, truth } = layout(t, bank);
    const before = P.frames(p);
    assert(before.some(P.candidate));
    for (const [i, f] of before.entries()) {
      const tr = truth[i];
      counts[tr.kind] = (counts[tr.kind] || 0) + 1;
      // This panel isolates planning by requiring identical eligibility in both
      // versions. Quantify the effect of different alpha gates separately.
      assert.equal(
        P.candidate({ ...f, info: legacy(f.data, f.w, f.h) }),
        tr.eligible,
        t.id + ' ' + tr.key + ' RC1'
      );
      assert.equal(P.candidate(f), tr.eligible, t.id + ' ' + tr.key + ' RC3');
    }
    for (const { data, dec } of entries) {
      data.wanted += sum(truth, (tr) => tr.edit);
      data.frames += before.length;
      const selections = {
        run: data.run,
        id: data.id,
        round: data.round,
        bank: bank + 1,
        expected: truth.filter((t) => t.edit).map((t) => t.key),
      };
      for (const key of arms) {
        const arm = data[key];
        if (!arm) continue;
        const selected = arm.error ? new Set() : scope.select(p, dec[key].filter);
        selections[key] = arm.error
          ? null
          : truth.filter((t, i) => selected.has(before[i])).map((t) => t.key);
        const { project, changes } = align(p, selected);
        const after = P.frames(project);
        assert.equal(changes.length, selected.size);
        for (const [i, f] of after.entries()) {
          const orig = before[i],
            tr = truth[i],
            changed = f.anchor.y !== orig.anchor.y;
          assert(
            f.data === orig.data &&
              f.anchor.x === orig.anchor.x &&
              f.state === orig.state &&
              f.manual === orig.manual
          );
          assert.equal(changed, selected.has(orig));
          if (changed) {
            assert.equal(f.anchor.y, tr.target);
            if (!tr.eligible) arm.protectedWrites++;
          }
          if (changed !== !!tr.edit) {
            arm.ok = false;
            if (changed) arm.extra++;
            else arm.miss++;
            arm.firstDiff ||= bank + 1 + '/' + tr.key + (changed ? ' extra' : ' missed');
          }
        }
      }
      frameLog.push(JSON.stringify(selections));
    }
  }
}
function analyzeRun(rows) {
  const split = (fn) => Object.fromEntries([...groupBy(rows, fn)].map(([k, g]) => [k, summary(g)]));
  return {
    all: stats(rows),
    direction: stats(rows.filter((r) => r.called)),
    positiveDirection: stats(rows.filter((r) => r.called && r.wanted)),
    qualitative: stats(rows.filter((r) => ['above', 'below', 'both', 'hold'].includes(r.group))),
    quantitative: stats(rows.filter((r) => ['numeric', 'complex'].includes(r.group))),
    positive: stats(rows.filter((r) => r.wanted)),
    rounds: split((r) => r.round),
    language: split((r) => r.language),
    groups: split((r) => r.group),
    routes: split((r) => r.route),

    noReply: sum(rows, (r) => !r.received) + sum(rows, (r) => r.missingDirection),
    retriesOrErrors: sum(rows, (r) => r.faults.length),
  };
}
function csv(rows) {
  const keys = Object.keys(rows[0]);
  function field(value) {
    const text = Array.isArray(value) ? JSON.stringify(value) : String(value ?? '');
    return /["\n,\r]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  }
  return [keys.join(','), ...rows.map((r) => keys.map((k) => field(r[k])).join(','))].join('\n') + '\n';
}
function flat(r) {
  const { rc1, local, hybrid, small, ...base } = r;
  return {
    ...base,
    ...Object.fromEntries(
      arms.flatMap((key) => Object.entries(r[key] || {}).map(([k, v]) => [key + '_' + k, v]))
    ),
  };
}
function main(input, out, freeze) {
  if (!input || !out) throw Error('node bench/general/score.cjs EVIDENCE_DIR NEW_RESULTS_DIR');
  const lock = json(freeze || path.join(input, 'freeze.json'));
  assert.equal(lock.candidate, '0.3.0-rc.3');
  for (const [file, expected] of Object.entries(lock.files))
    assert.equal(
      hash(fs.readFileSync(path.join(__dirname, '../..', file))),
      expected,
      'Locked source changed: ' + file
    );
  const basedir = path.join(input, 'runs');
  const names = fs
    .readdirSync(basedir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  assert(names.length);
  const tasks = new Map([...requests(), ...fresh(), ...transfer()].map((t) => [t.id, t]));
  const entries = [],
    runs = {};
  for (const name of names) {
    const { rows, ...meta } = readRun(path.join(basedir, name));
    runs[name] = meta;
    for (const row of rows) entries.push(record(tasks.get(row.id), row, name));
  }
  const counts = {},
    frameLog = [];
  const unique = groupBy(entries, (e) => e.data.id);
  let done = 0;
  for (const [id, g] of unique) {
    replay(tasks.get(id), g, counts, frameLog);
    if (++done % 24 === 0) console.log(done, '/', unique.size);
  }
  const data = entries.map((e) => e.data);
  for (const [name, g] of groupBy(data, (r) => r.run)) {
    const scores = analyzeRun(g);
    runs[name].scores = scores;
    const { n, rc1, local, hybrid, small } = scores.all;
    console.log(name, n, rc1.correct, local.correct, hybrid.correct, small?.correct ?? '—');
  }
  const { cases, ...stressTest } = stress();
  const { cases: novel, ...novelTest } = stress(true);
  // The original generator was frozen at RC2. Relabel its candidate column.
  const geometry = measure();
  for (const record of Object.values(geometry.byType)) {
    record.rc3 = record.rc2;
    delete record.rc2;
  }
  const result = {
    format: 'SpriteProofGeneralization/2',
    unique: unique.size,
    observations: entries.length,
    layouts: unique.size * 3,
    counts,
    geometry,
    novel: novelTest,
    stress: stressTest,
    runs,
  };
  fs.mkdirSync(out);
  const write = (file, text) => fs.writeFileSync(path.join(out, file), text, { flag: 'wx' });
  write('summary.json', JSON.stringify(result, null, 2) + '\n');
  write('cases.json', JSON.stringify(data) + '\n');
  write('cases.csv', csv(data.map(flat)));
  write('frames.jsonl', frameLog.join('\n') + '\n');
  write('stress.csv', csv(cases));
  write('novel.csv', csv(novel));
}
if (require.main === module) main(...process.argv.slice(2));
module.exports = { decision, readRun, stats, summary };
