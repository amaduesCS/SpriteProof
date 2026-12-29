'use strict';
// One HTTP response per case and variant. Only transient transport failures
// may be retried. Invalid or wrong answers stay in the transcript.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { tasks, fixture, rng } = require('./tasks.cjs');
const { variants, prompt } = require('./protocol.cjs');
const { complete, endpoint } = require('../cli/model.cjs');
const digest = (x) => createHash('sha256').update(x).digest('hex');
function schedule(rounds) {
  const rand = rng(24029),
    jobs = [];
  const shuffle = (a) => {
    for (let j = a.length - 1; j > 0; j--) {
      const k = rand(j + 1);
      [a[k], a[j]] = [a[j], a[k]];
    }
    return a;
  };
  for (let round = 1; round <= rounds; round++)
    for (const task of shuffle(tasks()))
      for (const variant of shuffle([...variants])) jobs.push({ round, task, variant });
  return jobs;
}
async function run() {
  const [dir, repeat = '3', concurrency = '1'] = process.argv.slice(2);
  const rounds = Number(repeat),
    workers = Number(concurrency);
  if (!dir || !Number.isInteger(rounds) || rounds < 1 || rounds > 10 || ![1, 2, 3, 4].includes(workers))
    throw Error('node bench/run.cjs NEW_DIR [rounds=3] [concurrency=1]');
  endpoint();
  if (!process.env.SPRITEPROOF_MODEL) throw Error('Set SPRITEPROOF_MODEL.');
  const jobs = schedule(rounds),
    temperature = 0.5,
    start = Date.now();
  const files = [
    'bench/tasks.cjs',
    'bench/protocol.cjs',
    'bench/run.cjs',
    'cli/model.cjs',
    'cli/scope.cjs',
    'src/core.js',
  ];
  const meta = {
    format: 'SpriteProofTrial/1',
    started: new Date(start).toISOString(),
    rounds,
    workers,
    temperature,
    maxTokens: 512,
    target: process.env.SPRITEPROOF_MODEL,
    variants,
    tasks: tasks().length,
    planned: jobs.length,
    metric: 'Exact edit set per instruction. Invalid outputs fail. Primary comparison: scope vs direct.',
    gate: 'Strict win each round, positive paired 95% task bootstrap lower bound, zero protected edits.',
    hashes: Object.fromEntries(
      files.map((f) => [f, digest(fs.readFileSync(path.resolve(__dirname, '..', f)))])
    ),
  };
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'protocol.json'), JSON.stringify(meta, null, 2) + '\n');
  const file = path.join(dir, 'responses.jsonl');
  let next = 0,
    done = 0;
  async function worker() {
    while (next < jobs.length) {
      const order = next++,
        { round, task, variant } = jobs[order];
      const { p } = fixture(task);
      const messages = prompt(variant, p, task.request);
      const row = {
        order,
        round,
        id: task.id,
        variant,
        promptHash: digest(JSON.stringify(messages)),
        faults: [],
      };
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          row.reply = await complete(messages, { temperature });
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
            attempt === 3
          )
            break;
          await delay(3000 * (attempt + 1));
        }
      }
      fs.appendFileSync(file, JSON.stringify(row) + '\n');
      console.log(
        ++done + '/' + jobs.length,
        Math.round((Date.now() - start) / 1000) + 's',
        round,
        task.id,
        variant,
        row.reply?.ms ?? row.faults
      );
    }
  }
  await Promise.all(Array.from({ length: workers }, worker));
  fs.writeFileSync(
    path.join(dir, 'timing.json'),
    JSON.stringify({ seconds: (Date.now() - start) / 1000 }) + '\n'
  );
}
if (require.main === module)
  run().catch((e) => {
    console.error(e);
    process.exitCode = 2;
  });
module.exports = { schedule, digest };
