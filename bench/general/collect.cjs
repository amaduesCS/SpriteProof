'use strict';
// Capture the same lossless reply for both planners. The new planner may answer
// locally before inference. If it defers, both arms receive the identical bytes.
const fs = require('node:fs'),
  path = require('node:path'),
  { createHash } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { complete, endpoint } = require('../../cli/model.cjs');
const { messages } = require('../../cli/scope.cjs');
const { rng } = require('../tasks.cjs');
const { requests, metadata } = require('./requests.cjs');
const hash = (x) => createHash('sha256').update(x).digest('hex');
function jobs(suite, rounds) {
  const deck =
    suite === 'transfer'
      ? require('./transfer.cjs').transfer()
      : suite === 'fresh'
        ? require('./fresh.cjs').fresh()
        : requests();
  const random = rng(64171),
    jobs = [];
  for (let round = 1; round <= rounds; round++) {
    // Four requests per category in the smaller cross-node replication.
    const queue = deck.filter((t) => suite !== 'sample' || t.key % 3 === 1);
    for (let i = queue.length - 1; i > 0; i--) {
      const j = random(i + 1);
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    for (const t of queue) {
      const body = messages(metadata(t), t.request);
      jobs.push({ id: t.id, round, messages: body, digest: hash(JSON.stringify(body)) });
      if (suite === 'transfer' && !require('../../cli/intent.cjs').resolve(metadata(t), t.request)) {
        const offer = require('../../cli/small.cjs').offer(metadata(t), t.request);
        if (offer)
          jobs.push({
            id: t.id + '#direction',
            round,
            messages: offer.messages,
            digest: hash(JSON.stringify(offer.messages)),
          });
      }
    }
  }
  return jobs;
}
async function run() {
  const [dir, suite = 'primary', backend = 'api', count = '1', concurrency = '1'] = process.argv.slice(2);
  const rounds = Number(count),
    workers = Number(concurrency);
  if (
    !dir ||
    !['primary', 'sample', 'fresh', 'transfer'].includes(suite) ||
    !['api', 'mlx'].includes(backend) ||
    ![1, 2, 3].includes(rounds) ||
    ![1, 2, 3].includes(workers)
  )
    throw Error('node collect.cjs NEW_DIR primary|sample|fresh|transfer api|mlx [rounds] [workers]');
  if (backend === 'api') {
    endpoint();
    if (!process.env.SPRITEPROOF_MODEL) throw Error('Set SPRITEPROOF_MODEL');
  }
  const queue = jobs(suite, rounds);
  const protocol = {
    format: 'SpriteProofTransfer/1',
    suite,
    rounds,
    backend,
    started: new Date().toISOString(),
    requestedModel: backend === 'mlx' ? 'mlx-community/Qwen3-1.7B-4bit' : process.env.SPRITEPROOF_MODEL,
    total: queue.length,
    temperature: rounds === 1 ? 0 : 0.45,
    maxTokens: 512,
    metric:
      'Exact selected set and valid output on each of three disjoint pixel layouts per instruction. Invalid replies fail. Also measure paired wins and additional selected frames.',
    comparison:
      'RC1 unchanged vs local, hybrid with identical fallback replies. On transfer also compare small with a one-letter masked direction request wherever eligible.',
    promptSet: hash(JSON.stringify(queue.map((j) => j.digest))),
  };
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'protocol.json'), JSON.stringify(protocol, null, 2) + '\n');
  if (backend === 'mlx') return fs.writeFileSync(path.join(dir, 'inputs.json'), JSON.stringify(queue));
  let index = 0,
    completed = 0;
  async function worker() {
    while (index < queue.length) {
      const { messages, ...row } = queue[index++];
      row.faults = [];
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          row.reply = await complete(messages, { temperature: protocol.temperature });
          break;
        } catch (e) {
          row.faults.push(e.code || 'MODEL_ERROR');
          if (
            attempt === 3 ||
            !['HTTP_429', 'HTTP_502', 'HTTP_503', 'HTTP_504', 'ECONNRESET', 'MODEL_TIMEOUT'].includes(e.code)
          )
            break;
          await delay(3000 * (attempt + 1));
        }
      }
      fs.appendFileSync(path.join(dir, 'responses.jsonl'), JSON.stringify(row) + '\n');
      console.log(++completed, '/', queue.length, row.reply?.ms || row.faults);
    }
  }
  await Promise.all(Array.from({ length: workers }, worker));
}
if (require.main === module)
  run().catch((e) => {
    console.error(e);
    process.exitCode = 2;
  });
module.exports = { jobs, hash };
