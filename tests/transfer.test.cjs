'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { spawnSync } = require('node:child_process');
const { load } = require('../cli/input.cjs');
const { resolve, readFilter } = require('../cli/intent.cjs');
const { offer, choose } = require('../cli/small.cjs');
const { select } = require('../cli/scope.cjs');
const { place, banks } = require('../bench/general/artwork.cjs');
const { jobs } = require('../bench/general/collect.cjs');
const { transfer } = require('../bench/general/transfer.cjs');
const P = require('../src/core.js');
const p = load('@demo');
function selected(s) {
  const result = resolve(p, s);
  assert.equal(result.route, 'local');
  return [...select(p, result.filter)].map((f) => Number(f.id.match(/(\d+)\.png$/)[1]));
}
test('one-based relative, range, exclusion and cadence rules preserve the airborne pose', () => {
  assert.deepEqual(selected('修正 Walk 最后三帧'), [6, 7, 8]);
  assert.deepEqual(selected('Fix Walk frames 3 to 7 except frame 5'), [3, 6, 7]);
  assert.deepEqual(selected('对齐所有偶数帧'), [2, 6, 8]);
  assert.deepEqual(selected('Correct every third frame starting at frame 2 in Walk'), [2, 5, 8]);
  assert.deepEqual(selected('修正 Walk 里悬空超过 12 像素的帧'), []);
  assert.deepEqual(selected('修正 Walk 里悬空至少 12 像素的帧'), [1, 2, 3, 5, 6, 7, 8]);
});
test('prefix-sharing and numeric names retain a common direction in a list', () => {
  const meta = {
    actions: ['Run', 'Run v2', 'Run v21', 'Run_alt'].map((name) => ({ name, frames: Array(12) })),
  };
  const r = resolve(meta, 'Fix sinking frames in Run v21, Run and Run_alt.');
  assert.deepEqual(r.filter.include, [
    { action: 3, dir: 'sink' },
    { action: 1, dir: 'sink' },
    { action: 4, dir: 'sink' },
  ]);
  assert.equal(resolve(meta, 'Fix Run v2 and skip frame 31')?.route !== 'local', true);
});
test('veto, invalid ranges, ambiguous cadence and incomplete clauses cannot become a local full clip', () => {
  for (const s of [
    '暂停，等我确认',
    '修正 Walk，撤回',
    'Keep every anchor fixed.',
    '对齐第 3 个动作',
    'Fix Walk last 50 frames',
    'Make every other frame of Walk nice',
  ])
    assert.equal(resolve(p, s).route, 'review');
  assert.equal(resolve(p, 'Fix Walk except the complicated part'), null);
  assert.equal(resolve(p, 'Fix Walk and the missing Track'), null);
});
test('fenced JSON requires one unambiguous complete reply and validated fields', () => {
  const valid = '\x60\x60\x60json\n{"include":[{"action":2}]}\n\x60\x60\x60';
  assert.equal(readFilter(p, { text: 'Result ' + valid + ' done' }).route, 'fenced');
  for (const text of [
    valid + valid,
    '{}' + valid,
    valid + '{}',
    valid.replace('2', '15'),
    'Result ' + valid.slice(0, -1),
  ])
    assert.throws(() => readFilter(p, { text }));
  assert.throws(() => readFilter(p, { text: valid, stop: 'length' }), { code: 'MODEL_STOP' });
});
test('direction-only fallback masks the one matched name and never guesses a range', () => {
  for (const s of [
    'Choose for Walk and Idle',
    'Walk 的第十帧好像太高了',
    'Except in Walk',
    'Lower the feet in the first half of Walk',
    'Please ground the character',
  ])
    assert.equal(offer(p, s), null);
  const o = offer(p, 'Walk 脚底和地面有缝的帮我落回去');
  assert.equal(o.action, 2);
  assert.doesNotMatch(JSON.stringify(o.messages), /Walk|Idle|\.png|base64/);
  for (const [letter, n] of [
    ['A', 7],
    ['B', 0],
    ['C', 7],
    ['D', 0],
  ])
    assert.equal(select(p, choose(o, { text: letter }).filter).size, n);
  for (const text of ['', 'A B', 'A.', 'C\nD', '{"include":[]}', 'a'])
    assert.throws(() => choose(o, { text }));
  assert.throws(() => choose(o, { text: 'A', stop: 'length' }), { code: 'MODEL_STOP' });
});
test('CLI runs out of tree with no endpoint. Reviews write nothing and plans apply to a separate file', (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-general-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const cli = (...args) => {
    const r = spawnSync(
      process.execPath,
      [path.resolve(__dirname, '../bin/spriteproof'), ...args, '--json'],
      { cwd, encoding: 'utf8', env: { ...process.env, SPRITEPROOF_MODEL: '', SPRITEPROOF_BASE_URL: '' } }
    );
    assert.equal(r.stderr, '');
    const result = JSON.parse(r.stdout);
    assert.equal(result.exitCode, r.status);
    return result;
  };
  const plan = (s, ...flags) => cli('plan', '@demo', '--request', s, '--out', 'next.json', ...flags);
  assert.equal(plan('别调整脚底，改帧率').route, 'review');
  assert.equal(plan('稍微看一下', '--strategy', 'local').route, 'review');
  assert.equal(plan('把 Walk 第三帧和第五帧的脚挪下去', '--strategy', 'small').route, 'review');
  assert.equal(plan('Fix Walk', '--strategy', 'small', '--consensus').exitCode, 2);
  assert.equal(plan('Fix Walk', '--strategy', 'not-a-strategy').exitCode, 2);
  assert.equal(fs.readdirSync(cwd).length, 0);
  const ok = plan('对齐 Walk 最后三帧');
  assert.equal(ok.route, 'local');
  assert.equal(ok.voting.calls, 0);
  assert.equal(ok.plannedFrames, 3);
  const applied = cli('apply', '@demo', '--plan', 'next.json', '--out', 'result.spriteproof.json');
  assert.deepEqual(applied.changes, ok.changes);
  const saved = load(path.join(cwd, 'result.spriteproof.json'));
  assert.equal(P.frames(saved).filter(P.candidate).length, 4);
  assert.equal(P.gap(saved.actions[1].frames[3]), 5);
  assert.equal(saved.actions[0].frames[1].anchor.x, 49);
});
test('supported silhouette rejects detached islands and shadows while allowing a faded body', () => {
  for (const bank of banks) {
    for (const kind of ['island', 'shadow', 'edge', 'dust', 'manual', 'blank', 'air', 'review'])
      assert(!P.candidate(place(bank[0], -9, kind, 'clip').f));
    const { f, target } = place(bank[0], -9, 'clean', 'clip');
    assert(P.candidate(f));
    for (let i = 3; i < f.data.length; i += 4) f.data[i] = Math.ceil(f.data[i] * 0.75);
    f.info = P.analyze(f.data, f.w, f.h);
    assert(P.candidate(f));
    assert.equal(P.snap(f).anchor.y, target);
  }
});
test('final request deck has distinct bilingual prompts and a second job only on the direction route', () => {
  const items = transfer();
  assert.equal(items.length, 120);
  assert.equal(new Set(items.map((t) => t.request)).size, 120);
  assert.equal(items.filter((t) => t.language === 'zh').length, 60);
  assert(items.every((t) => t.lengths.reduce((a, b) => a + b) <= P.LIMIT.count));
  const queue = jobs('transfer', 1);
  assert.equal(queue.filter((t) => !t.id.endsWith('#direction')).length, 120);
  assert.equal(queue.filter((t) => t.id.endsWith('#direction')).length, 65);
});
