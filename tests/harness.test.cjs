'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  http = require('node:http');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { load } = require('../cli/input.cjs');
const { prepare, replay } = require('../cli/planner.cjs');
const { messages, select, interpret } = require('../cli/scope.cjs');
const { parseReply } = require('../cli/model.cjs');
const P = require('../src/core.js');
const { fixture, tasks } = require('../bench/tasks.cjs');
const { list } = require('../bench/holdout.cjs');
const { inspectRun } = require('../bench/score.cjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-scope-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const bin = path.resolve(__dirname, '../bin/spriteproof');
const read = (name) => JSON.parse(fs.readFileSync(path.join(tmp, name), 'utf8'));
const all = { include: [{ action: '*' }], exclude: [] };
const request = '只改 Walk 第 3 至 6 帧';
async function cli(args, url) {
  const env = { ...process.env, SPRITEPROOF_BASE_URL: url || '', SPRITEPROOF_MODEL: 'test-local' };
  const result = await promisify(execFile)(process.execPath, [bin, ...args, '--json'], {
    cwd: tmp,
    env,
    timeout: 8000,
  }).catch((e) => e);
  assert.equal(result.stderr, '');
  const report = JSON.parse(result.stdout);
  assert.equal(report.exitCode, result.code ?? 0);
  return report;
}
async function server(t, handler) {
  const s = http.createServer((req, res) => {
    let text = '';
    req.on('data', (part) => (text += part));
    req.on('end', () => handler(JSON.parse(text), res, req));
  });
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  t.after(() => s.close());
  return 'http://127.0.0.1:' + s.address().port + '/v1';
}
test('scope selects action-local inclusive ranges, subtracts exclusions and never unlocks anything', () => {
  const p = load('@demo');
  const filter = {
    include: [{ action: 2, from: 2, to: 6, dir: 'float', min: 12, max: 12 }],
    exclude: [{ action: 2, from: 5, to: 5 }],
  };
  const { plan, project } = prepare(p, request, filter);
  assert.deepEqual(
    plan.changes.map((c) => c.id),
    ['walk_02.png', 'walk_03.png', 'walk_06.png']
  );
  assert.equal(project.actions[1].frames[3].anchor.y, 86);
  assert.equal(project.actions[0].frames[1].anchor.x, 49);
  assert.equal(select(p, { include: [{ action: '*', dir: 'sink' }] }).size, 0);
  assert.equal(select(project, filter).size, 0);
  assert.equal(select(p, all).size, 7);
});
test('scope and reply parser reject invalid, out-of-range, ambiguous or truncated output', () => {
  const p = load('@demo');
  for (const item of [
    {},
    { action: 0 },
    { action: 3 },
    { action: 2, to: 9 },
    { action: 'Walk' },
    { action: 1, from: 4, to: 1 },
    { action: 1, min: null },
    { action: 1, min: 4, max: 3 },
    { action: 1, dir: 'down' },
    { action: 2, from: 1.5 },
    { action: 1, allowManual: true },
    { action: 1, exec: 'align' },
  ])
    assert.throws(() => select(p, { include: [item] }), { code: 'SCOPE' });
  for (const text of ['bad', '{}', 'null', '{"include":[],"cmd":"test"}', '{"include":[],"exclude":null}'])
    assert.throws(() => interpret(p, { text }));
  assert.throws(() => parseReply({ text: '{}', stop: 'length' }), { code: 'MODEL_STOP' });
  assert.deepEqual(parseReply({ text: '```json\n{}\n```' }), {});
  assert.throws(() => messages(p, ' '), { code: 'REQUEST' });
});
test('reviewed plans bind the source pixels, order, manual state and exact proposed changes', () => {
  const p = load('@demo'),
    { plan } = prepare(p, request, all);
  for (const edit of [
    (p) => p.fps++,
    (p) => p.actions[1].frames.reverse(),
    (p) => (P.frames(p)[0].manual = true),
    (p) => (P.frames(p)[0].data[0] ^= 1),
    (p) => P.frames(p)[1].anchor.x++,
    (p) => (p.actions[0].name = 'New'),
  ]) {
    const changed = load('@demo');
    edit(changed);
    assert.throws(() => replay(changed, plan), { code: 'STALE_PLAN' });
  }
  for (const edit of [
    (v) => v.changes[0].to.y++,
    (v) => (v.filter.include[0].to = 2),
    (v) => (v.request = 'other'),
    (v) => (v.changes = []),
  ]) {
    const copy = structuredClone(plan);
    edit(copy);
    assert.throws(() => replay(p, copy), { code: 'PLAN_CHANGED' });
  }
  assert.equal(replay(p, plan).plan.changes.length, 7);
});
test('opt-in loopback planning sends only action names, counts and request. Offline replay never overwrites', async (t) => {
  let calls = 0;
  const url = await server(t, (body, res, req) => {
    calls++;
    assert.equal(req.url, '/v1/chat/completions');
    assert.equal(body.temperature, 0);
    assert.deepEqual(JSON.parse(body.messages[1].content), {
      request,
      actions: [
        { action: 1, name: 'Idle', frames: 4 },
        { action: 2, name: 'Walk', frames: 8 },
      ],
    });
    assert.doesNotMatch(JSON.stringify(body), /base64|walk_01.png|spriteproof.json/);
    const content = JSON.stringify({ include: [{ action: 2, from: 3, to: 6 }] });
    res.end(
      JSON.stringify({ model: 'test-local', choices: [{ message: { content }, finish_reason: 'stop' }] })
    );
  });
  const planned = await cli(
    ['plan', '@demo', '--strategy', 'model', '--request', request, '--out', 'selection.json'],
    url
  );
  assert.equal(planned.exitCode, 1);
  assert.equal(planned.previewOnly, true);
  assert.equal(planned.plannedFrames, 3);
  assert.equal(planned.afterPreview.autoFixable, 4);
  const plan = read('selection.json');
  assert.equal(plan.format, 'SpriteProofPlan/1');
  const args = ['apply', '@demo', '--plan', 'selection.json', '--out', 'next.spriteproof.json'];
  const applied = await cli(args);
  assert.equal(applied.changedFrames, 3);
  assert.deepEqual(applied.changes, planned.changes);
  assert.equal((await cli(args)).error.code, 'EEXIST');
  const result = read('next.spriteproof.json');
  assert.deepEqual(
    result.actions[1].frames.map((f) => f.anchor.y),
    [98, 98, 86, 86, 86, 86, 98, 98]
  );
  assert.equal((await cli(['apply', 'next.spriteproof.json', ...args.slice(2)])).error.code, 'STALE_PLAN');
  assert.equal(calls, 1);
});
test('no external endpoints, redirects, malformed answers, or silent fallback', async (t) => {
  const args = ['plan', '@demo', '--strategy', 'model', '--request', '只检查', '--out', 'bad.json'];
  for (const url of [
    '',
    'https://example.com/v1',
    'http://user@test.invalid/v1',
    'http://127.0.0.1/v1?key=value',
  ])
    assert.equal((await cli(args, url)).error.code, 'MODEL_URL');
  let calls = 0;
  const api = await server(t, (body, res) => {
    if (++calls === 1) {
      res.writeHead(302, { Location: 'http://example.com' });
      res.end();
      return;
    }
    res.end(JSON.stringify({ choices: [{ message: { content: 'not JSON' } }] }));
  });
  assert.equal((await cli(args, api)).error.code, 'HTTP_302');
  assert.equal((await cli(args, api)).error.code, 'MODEL_JSON');
  assert.ok(!fs.existsSync(path.join(tmp, 'bad.json')));
});
test('all 60 fixtures have measured exact offsets, independent truth, weak evidence and protected contacts', () => {
  const observed = new Set();
  for (const task of [...tasks(), ...list]) {
    const { p, truth } = fixture(task),
      frames = P.frames(p);
    const candidates = select(p, all);
    truth.forEach((t, i) => {
      observed.add(t.kind);
      assert.equal(candidates.has(frames[i]), t.safe);
      if (t.safe) assert.equal(frames[i].info.bounds.bottom, t.target);
    });
  }
  for (const k of ['manual', 'blank', 'edge', 'dust', 'air', 'unknown', 'normal']) assert.ok(observed.has(k));
});
test('bad proposals, correct abstention, malformed output and artifact verification score separately', () => {
  const task = tasks()[0],
    f = fixture(task),
    empty = tasks().at(-1);
  const run = (t, x, variant, text) => inspectRun(x, { variant, round: 1, reply: { text } }, t, true);
  const good = run(task, f, 'scope', JSON.stringify(all));
  assert.ok(good.exact && good.verified && !good.protectedWrite);
  const unsafe = run(task, f, 'direct', '{"1":[4]}');
  assert.equal(unsafe.denied.length, 1);
  assert.equal(unsafe.protectedWrite, 0);
  assert.ok(!unsafe.exact);
  assert.ok(run(empty, fixture(empty), 'shortlist', '{}').exact);
  assert.equal(run(empty, fixture(empty), 'scope', 'bad').exact, false);
});
test('consensus compares selected frames, rejects conflicting votes and changed backends', () => {
  const { consensus } = require('../cli/planner.cjs');
  const p = load('@demo');
  const reply = (s) => ({ model: 'one', text: JSON.stringify(s) });
  const first = reply(all),
    second = reply({ include: [{ action: 2 }] }),
    none = reply({ include: [] });
  const votes = consensus(p, [first, second, none]);
  assert.equal(votes.voting.agreed, 2);
  assert.equal(select(p, votes.filter).size, 7);
  const conflict = consensus(p, [first, none, { model: 'one', text: 'bad' }]);
  assert.equal(conflict.filter, undefined);
  assert.equal(conflict.voting.invalid, 1);
  assert.throws(() => consensus(p, [first, second, { ...none, model: 'two' }]), { code: 'MODEL_CHANGED' });
});
test('no agreement creates no plan, no candidate skips model and empty plan creates no edited file', async (t) => {
  let i = 0;
  const url = await server(t, (body, res) => {
    assert.equal(body.temperature, 0.5);
    const content = JSON.stringify({ include: [{ action: 2, from: ++i }] });
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  const result = await cli(
    [
      'plan',
      '@demo',
      '--strategy',
      'model',
      '--request',
      request,
      '--consensus',
      '--out',
      'no-agreement.json',
    ],
    url
  );
  assert.equal(result.status, 'review');
  assert.equal(result.issues[0].code, 'disagreement');
  assert.equal(i, 3);
  assert.ok(!fs.existsSync(path.join(tmp, 'no-agreement.json')));
  const raw = path.resolve(__dirname, '../examples/Walk');
  const empty = await cli(['plan', raw, '--request', request, '--out', 'empty.json']);
  assert.equal(empty.voting.calls, 0);
  assert.equal(empty.summary.review, 8);
  const saved = await cli(['apply', raw, '--plan', 'empty.json', '--out', 'empty.spriteproof.json']);
  assert.equal(saved.changedFrames, 0);
  assert.ok(!fs.existsSync(path.join(tmp, 'empty.spriteproof.json')));
});
test('small mode never sends clip metadata to the direction classifier and records the reply route', async (t) => {
  let calls = 0;
  const url = await server(t, (body, res) => {
    calls++;
    const data = JSON.parse(body.messages[1].content);
    assert.deepEqual(Object.keys(data), ['request']);
    assert.match(data.request, /\[CLIP\]/);
    assert.doesNotMatch(JSON.stringify(body), /Walk|Idle|walk_01/);
    res.end(
      JSON.stringify({
        model: 'tiny',
        choices: [{ message: { content: calls === 1 ? 'A' : 'D' }, finish_reason: 'stop' }],
      })
    );
  });
  const cmd = [
    'plan',
    '@demo',
    '--strategy',
    'small',
    '--request',
    'Please level out Walk where heels hover above the floor',
  ];
  const ok = await cli(cmd, url);
  assert.equal(ok.route, 'direction');
  assert.equal(ok.voting.calls, 1);
  assert.equal(ok.plannedFrames, 7);
  const skipped = await cli([...cmd, '--out', 'unwritten.json'], url);
  assert.equal(skipped.status, 'review');
  assert.equal(skipped.voting.calls, 1);
  assert.equal(fs.existsSync(path.join(tmp, 'unwritten.json')), false);
  assert.equal(calls, 2);
});
