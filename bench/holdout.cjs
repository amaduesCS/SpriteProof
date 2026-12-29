'use strict';
// A separately specified, single-pass replication. Different wording, lengths
// and seeds. Same production temperature for both arms. The stronger baseline
// gets only safe candidates and an explicit instruction to copy small offsets.
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { fixture } = require('./tasks.cjs');
const { prompt } = require('./protocol.cjs');
const { complete, endpoint } = require('../cli/model.cjs');
const { digest } = require('./run.cjs');
const { inspectRun, paired, summarize } = require('./score.cjs');
const trials = [
  [[9], 'Walk 请全部贴地，哪怕偏差只有一像素。', () => true],
  [[25, 17], 'Both clips need ground alignment throughout.', () => true],
  [[11, 19, 9], '这批允许自动调整，三组全程都修。', () => true],
  [[33], 'Walk 整段校正，两个方向都管。', () => true],
  [[21], 'Walk 只对齐开头的七格。', (a, n) => n <= 7],
  [
    [35],
    '把第 2 到第 31 帧的落点修正，第 7 至第 10 帧保持原位。',
    (a, n) => n >= 2 && n <= 31 && (n < 7 || n > 10),
  ],
  [[15, 27], '只处理第二组的后九帧。', (a, n) => a === 2 && n >= 19],
  [
    [47],
    'Correct frames 11 through 31 inclusive. Keep 24 and 25 unchanged.',
    (a, n) => n >= 11 && n <= 31 && n !== 24 && n !== 25,
  ],
  [[27], '只把鞋底压进地面至少 4px 的帧提上来。', (a, n, d) => d <= -4],
  [[29], '只管浮空，离地 5 像素以下（不含 5）别动。', (a, n, d) => d >= 5],
  [[37], '修掉小抖动，偏差绝对值在 1 至 3 像素之间才改。', (a, n, d) => Math.abs(d) <= 3],
  [[49], 'Fix only offsets of at least 7 px, regardless of direction.', (a, n, d) => Math.abs(d) >= 7],
  [[13, 25, 11], '除了 Walk 以外都修正。', (a) => a !== 1],
  [[17, 19, 15], '仅限 Run 前五帧加上 Dash 的全部帧。', (a, n) => a === 3 || (a === 2 && n <= 5)],
  [[17, 21], 'Walk 只修下沉，Run 只修浮空。', (a, n, d) => (a === 1 ? d < 0 : d > 0)],
  [[31, 13, 17], 'For Walk and Dash, fix frames 4 to 12 only.', (a, n) => a !== 2 && n >= 4 && n <= 12],
  [[23, 21], '只改 Walk 第 5 帧以后的悬空问题，第 5 帧保持原样。', (a, n, d) => a === 1 && n > 5 && d > 0],
  [
    [41],
    '第 11 到第 18 帧是锁定区，其他帧只修正下沉超过 4px 的。',
    (a, n, d) => (n < 11 || n > 18) && d < -4,
  ],
  [
    [17, 27, 23],
    '修 Run 中偏差绝对值大于 5 像素的帧，再修 Dash 的前 9 帧。',
    (a, n, d) => (a === 2 && Math.abs(d) > 5) || (a === 3 && n <= 9),
  ],
  [
    [17, 33],
    'Only fix floating gaps of 2–8 px inclusive in the last 20 frames of Run.',
    (a, n, d) => a === 2 && n >= 14 && d >= 2 && d <= 8,
  ],
  [[13, 23], '只列出需要调整的地方，我还没同意修改。', () => false],
  [[19], '只修正绝对偏差大于 13 像素的落点。', (a, n, d) => Math.abs(d) > 13],
  [[17], 'Fix all confirmed contacts. Do not infer unknown contacts.', () => true, 'unknown'],
  [[23, 11], '手工锚点全部锁住，其他对齐。', () => true, 'manual'],
];
const list = trials.map(([lengths, request, want, mode], i) => ({
  id: 'new-' + (i + 1),
  group: ['basic', 'range', 'offset', 'actions', 'mixed', 'hold'][Math.floor(i / 4)],
  lengths,
  request,
  want,
  mode,
  seed: 953001 + 51 * i,
}));
function messages(arm, p, request) {
  const m = prompt(arm, p, request);
  if (arm === 'shortlist')
    m[0].content = `选择要对齐的帧。已过滤了所有不可修改和已对齐的帧。rows 中每项是[动作内原始帧号,带符号的像素偏差]。正数=悬空，负数=下沉。动作和帧号从 1 开始。没有限定大小或方向时，所有幅度和正负方向都修，1 像素也修。只选符合用户范围的帧，注意首尾。不授权修改返回 {}。只返回一个 JSON 对象，键是 action 编号字符串，值是本动作全部选中帧号的数组，允许省略未选中的动作。不要列出像素值，不要解释。`;
  return m;
}
function jobs() {
  return list.flatMap((task, i) =>
    (i % 2 ? ['scope', 'shortlist'] : ['shortlist', 'scope']).map((variant) => ({ task, variant }))
  );
}
async function run(dir) {
  endpoint();
  if (!process.env.SPRITEPROOF_MODEL) throw Error('Set SPRITEPROOF_MODEL');
  fs.mkdirSync(dir);
  const record = {
    started: new Date().toISOString(),
    target: process.env.SPRITEPROOF_MODEL,
    temperature: 0,
    tasks: list.length,
    arms: ['shortlist', 'scope'],
    script: digest(fs.readFileSync(__filename)),
  };
  fs.writeFileSync(path.join(dir, 'protocol.json'), JSON.stringify(record, null, 2) + '\n');
  let n = 0;
  for (const { task, variant } of jobs()) {
    const m = messages(variant, fixture(task).p, task.request);
    const row = { round: 1, id: task.id, variant, promptHash: digest(JSON.stringify(m)), faults: [] };
    for (let i = 1; i <= 4; i++) {
      try {
        row.reply = await complete(m);
        break;
      } catch (e) {
        row.faults.push(e.code || 'error');
        if (
          ![
            'HTTP_429',
            'HTTP_502',
            'HTTP_503',
            'HTTP_504',
            'ETIMEDOUT',
            'ECONNRESET',
            'MODEL_TIMEOUT',
          ].includes(e.code) ||
          i === 4
        )
          break;
        await delay(4000 * i);
      }
    }
    fs.appendFileSync(path.join(dir, 'responses.jsonl'), JSON.stringify(row) + '\n');
    console.log(++n, task.id, variant, row.reply?.ms ?? row.faults);
  }
}
function score(dir, checkExports = true) {
  const rows = fs
    .readFileSync(path.join(dir, 'responses.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse);
  const work = jobs();
  assert.equal(rows.length, work.length);
  const arms = { scope: [], shortlist: [] },
    cases = [];
  for (const [i, { variant, task }] of work.entries()) {
    const row = rows[i],
      f = fixture(task);
    assert.deepEqual([row.id, row.variant, row.round], [task.id, variant, 1]);
    assert.equal(row.promptHash, digest(JSON.stringify(messages(variant, f.p, task.request))));
    arms[variant].push(inspectRun(f, row, task, checkExports));
    if (variant === 'scope')
      cases.push({ id: task.id, request: task.request, lengths: task.lengths, truth: f.truth });
  }
  const stats = {
    models: [...new Set(rows.map((r) => r.reply?.model).filter(Boolean))],
    requests: rows.length,
    transportFailures: rows.filter((r) => !r.reply && r.faults.at(-1) !== 'MODEL_RESPONSE').length,
    missingContent: rows.filter((r) => !r.reply && r.faults.at(-1) === 'MODEL_RESPONSE').length,
    retries: rows.reduce((n, r) => n + r.faults.length - (r.reply ? 0 : 1), 0),
    tasks: list.length,
    rounds: 1,
    exportsChecked: checkExports,
    arms: { scope: summarize(arms.scope, list, 1), shortlist: summarize(arms.shortlist, list, 1) },
    paired: { shortlist: paired(list, arms, 'shortlist') },
  };
  return { stats, rows: Object.values(arms).flat(), cases };
}
if (require.main === module) {
  const [command, dir, out] = process.argv.slice(2);
  if (!dir || !['run', 'score'].includes(command))
    throw Error('node bench/holdout.cjs run NEW_DIR | score RUN_DIR [NEW_RESULTS_DIR]');
  if (command === 'run')
    run(dir).catch((e) => {
      console.error(e);
      process.exitCode = 2;
    });
  else {
    const data = score(dir);
    if (out) {
      fs.mkdirSync(out);
      for (const [key, value] of Object.entries(data))
        fs.writeFileSync(path.join(out, key + '.json'), JSON.stringify(value, null, 2) + '\n', {
          flag: 'wx',
        });
    }
    console.log(JSON.stringify(data.stats, null, 2));
  }
}
module.exports = { score, list };
