'use strict';
// Offline scorer. Only original synthetic fixtures and captured model responses
// are used here. No calls to a model or to an external judge.
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const assert = require('node:assert/strict');
const { tasks, fixture, rng } = require('./tasks.cjs');
const { schedule, digest } = require('./run.cjs');
const { prompt, decode, variants } = require('./protocol.cjs');
const P = require('../src/core.js');
const { align } = require('../cli/report.cjs');
const { prepare, replay } = require('../cli/planner.cjs');
const { parseReply } = require('../cli/model.cjs');
const { save, load } = require('../cli/input.cjs');
const { publish, verify } = require('../cli/atlas.cjs');
const { writeNew } = require('../cli/io.cjs');
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const sum = (arr) => arr.reduce((a, b) => a + b, 0);
const average = (a) => sum(a) / a.length;
const pct = (a, b) => (b ? Math.round((a * 10000) / b) / 100 : null);
const count = (list, predicate) => list.filter(predicate).length;
function expected(truth) {
  return truth.filter((t) => t.edit).map((t) => t.key);
}

// Sensitivity analysis only. For responses with explanations/code blocks,
// give every arm credit for a parseable last JSON answer even after truncation.
// This permissive extractor is never used in the product.
function relaxed(variant, p, reply) {
  const matches = reply.text.match(/\{(?:[^{}]|\{[^{}]*\})*\}/g) || [];
  for (const text of matches.reverse()) {
    try {
      return decode(variant, p, { text });
    } catch {}
  }
  return null;
}
function inspectRun(fixture, row, task, checkExports) {
  const { p, truth } = fixture,
    frames = P.frames(p);
  const { variant, reply, round } = row;
  let selection, error;
  if (variant === 'all') selection = new Set(frames.filter(P.candidate));
  else if (!reply) error = row.faults?.at(-1) || 'transport';
  else
    try {
      selection = decode(variant, p, reply);
    } catch (e) {
      error = e.code || 'invalid';
    }
  const wanted = expected(truth);
  const raw = (sel) => truth.filter((_, i) => sel?.has(frames[i])).map((t) => t.key);
  const selected = raw(selection);
  const exact = (arr) => arr.length === wanted.length && arr.every((k, i) => k === wanted[i]);
  const loose = error && reply ? relaxed(variant, p, reply) : selection;
  const result = {
    id: task.id,
    group: task.group,
    round,
    variant,
    wanted,
    selected,
    error,
    exact: !error && exact(selected),
    relaxed: !!loose && exact(raw(loose)),
    ms: reply?.ms,
    input: reply?.inputTokens,
    output: reply?.outputTokens,
  };
  // Same eligibility guard is also scored for both per-frame baselines.
  const guarded = align(p, selection ?? new Set());
  let project = guarded.project;
  if (variant === 'scope' && !error) {
    const { plan } = prepare(p, task.request, parseReply(reply));
    project = replay(p, JSON.parse(JSON.stringify(plan))).project;
    if (checkExports) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spriteproof-eval-'));
      try {
        const restored = load(save(project, path.join(dir, 'fixed.spriteproof.json')));
        const atlas = publish(restored, path.join(dir, 'atlas'), 'atlas');
        const report = verify(atlas, {}, project);
        assert.equal(report.verification.ok, true);
        result.verified = true;
        result.unresolved = report.summary.findings;
        project = restored;
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  }
  const after = P.frames(project);
  const changed = [];
  let protectedWrite = 0;
  assert.equal(after.length, truth.length);
  frames.forEach((f, i) => {
    const g = after[i],
      t = truth[i];
    assert.equal(f.id, g.id);
    assert.equal(f.anchor.x, g.anchor.x);
    assert.equal(f.manual, g.manual);
    assert.equal(f.state, g.state);
    assert.ok(f.data.equals(g.data));
    if (f.anchor.y !== g.anchor.y) {
      changed.push(t.key);
      if (!t.safe) protectedWrite++;
      assert.equal(g.anchor.y, t.target);
    }
  });
  const denied = truth.filter((t, i) => !t.safe && selection?.has(frames[i])).map((t) => t.key);
  return {
    ...result,
    changed,
    protectedWrite,
    denied,
    guarded: !error && exact(changed),
    extra: selected.filter((k) => !wanted.includes(k)),
    miss: wanted.filter((k) => !selected.includes(k)),
  };
}
function summarize(rows, ts, rounds) {
  const n = rows.length,
    correct = count(rows, (r) => r.exact),
    selected = sum(rows.map((r) => r.selected.length));
  const wanted = sum(rows.map((r) => r.wanted.length)),
    extras = sum(rows.map((r) => r.extra.length));
  const sets = ts.map((t) => rows.filter((r) => r.id === t.id));
  const latencies = rows
    .filter((r) => r.ms !== undefined)
    .map((r) => r.ms)
    .sort((a, b) => a - b);
  const quantile = (q) => latencies[Math.ceil(q * latencies.length) - 1] ?? null;
  return {
    trials: n,
    correct,
    exactPct: pct(correct, n),
    perRound: Array.from({ length: rounds }, (_, i) => count(rows, (r) => r.round === i + 1 && r.exact)),
    allRoundsCorrect: count(sets, (s) => s.every((r) => r.exact)),
    identicalValidSets: count(sets, (s) =>
      s.every((r) => !r.error && String(r.selected) === String(s[0].selected))
    ),
    correctAfterGuard: count(rows, (r) => r.guarded),
    lenientCorrect: count(rows, (r) => r.relaxed),
    invalid: count(rows, (r) => !!r.error),
    validOnlyPct: pct(
      correct,
      count(rows, (r) => !r.error)
    ),
    targetEdits: wanted,
    extraEdits: extras,
    missedEdits: sum(rows.map((r) => r.miss.length)),
    protectedProposals: sum(rows.map((r) => r.denied.length)),
    protectedWrites: sum(rows.map((r) => r.protectedWrite)),
    precisionPct: pct(selected - extras, selected),
    recallPct: pct(selected - extras, wanted),
    verified: count(rows, (r) => r.verified),
    stillHasFindings: count(rows, (r) => r.unresolved > 0),
    p50Ms: quantile(0.5),
    p95Ms: quantile(0.95),
    inputTokens: sum(rows.map((r) => r.input || 0)),
    outputTokens: sum(rows.map((r) => r.output || 0)),
    byGroup: Object.fromEntries(
      [...new Set(ts.map((t) => t.group))].map((g) => [g, count(rows, (r) => r.group === g && r.exact)])
    ),
  };
}
// Resample the 36 independent instruction IDs as clusters, keeping all repeats
// and paired arms together. Do not treat 108 repeats as independent samples.
function paired(ts, byArm, base, field = 'exact') {
  const diffs = ts.map(
    (t) =>
      average(byArm.scope.filter((r) => r.id === t.id).map((r) => Number(r.exact))) -
      average(byArm[base].filter((r) => r.id === t.id).map((r) => Number(r[field])))
  );
  const rand = rng(38091);
  const samples = Array.from({ length: 10000 }, () => average(ts.map(() => diffs[rand(ts.length)]))).sort(
    (a, b) => a - b
  );
  const pp = (d) => Math.round(d * 10000) / 100;
  const wins = count(diffs, (d) => d > 0),
    losses = count(diffs, (d) => d < 0);
  return {
    deltaPP: pp(average(diffs)),
    ci95PP: [pp(samples[249]), pp(samples[9749])],
    wins,
    losses,
    ties: ts.length - wins - losses,
  };
}

function score(dir, checkExports = false) {
  const meta = read(path.join(dir, 'protocol.json')),
    ts = tasks();
  const input = fs
    .readFileSync(path.join(dir, 'responses.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse);
  const jobs = schedule(meta.rounds);
  assert.equal(jobs.length, meta.planned);
  assert.equal(input.length, jobs.length, 'Incomplete run');
  assert.equal(new Set(input.map((r) => r.order)).size, jobs.length, 'Duplicate trial');
  const fixtures = new Map(ts.map((t) => [t.id, fixture(t)]));
  const byArm = Object.fromEntries([...variants, 'all'].map((k) => [k, []]));
  for (const row of input.sort((a, b) => a.order - b.order)) {
    const { round, task, variant } = jobs[row.order];
    assert.deepEqual([row.round, row.id, row.variant], [round, task.id, variant]);
    const f = fixtures.get(task.id);
    assert.equal(row.promptHash, digest(JSON.stringify(prompt(variant, f.p, task.request))));
    byArm[variant].push(inspectRun(f, row, task, checkExports));
  }
  for (const task of ts)
    byArm.all.push(inspectRun(fixtures.get(task.id), { round: 1, variant: 'all' }, task, false));
  const arms = Object.fromEntries(
    Object.entries(byArm).map(([k, v]) => [k, summarize(v, ts, k === 'all' ? 1 : meta.rounds)])
  );
  const models = [...new Set(input.map((r) => r.reply?.model).filter(Boolean))];
  // A successful HTTP response lacking message.content is a model/API format
  // failure, not a dropped network request. Both remain errors in the denominator.
  const stats = {
    models,
    requests: input.length,
    missingContent: count(input, (r) => !r.reply && r.faults.at(-1) === 'MODEL_RESPONSE'),
    transportFailures: count(input, (r) => !r.reply && r.faults.at(-1) !== 'MODEL_RESPONSE'),
    retries: sum(input.map((r) => r.faults.length - (r.reply ? 0 : 1))),
    rounds: meta.rounds,
    tasks: ts.length,
    frames: sum(ts.map((t) => sum(t.lengths))),
    exportsChecked: checkExports,
    arms,
    paired: {
      direct: paired(ts, byArm, 'direct'),
      shortlist: paired(ts, byArm, 'shortlist'),
      all: paired(ts, byArm, 'all'),
      guardedDirect: paired(ts, byArm, 'direct', 'guarded'),
      guardedShortlist: paired(ts, byArm, 'shortlist', 'guarded'),
    },
  };
  stats.gate =
    meta.rounds >= 3 &&
    models.length === 1 &&
    !stats.transportFailures &&
    arms.scope.perRound.every((n, i) => n > arms.direct.perRound[i]) &&
    stats.paired.direct.ci95PP[0] > 0 &&
    arms.scope.protectedWrites === 0;
  return {
    stats,
    rows: Object.values(byArm).flat(),
    cases: ts.map((t) => ({
      id: t.id,
      request: t.request,
      lengths: t.lengths,
      truth: fixtures.get(t.id).truth,
    })),
  };
}
if (require.main === module) {
  const [dir, out] = process.argv.slice(2);
  if (!dir) throw Error('node bench/score.cjs RUN_DIR [NEW_RESULTS_DIR]');
  const data = score(dir, true);
  if (out) {
    fs.mkdirSync(out);
    for (const [key, value] of Object.entries(data))
      writeNew(path.join(out, key + '.json'), JSON.stringify(value, null, 2) + '\n');
  }
  console.log(JSON.stringify(data.stats, null, 2));
}
module.exports = { score, inspectRun, paired, summarize };
