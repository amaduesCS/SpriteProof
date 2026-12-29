'use strict';
// Exploratory only. Replay all three captured runs per task, including
// failures. Do not use target labels to choose a proposal.
const { readFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { consensus } = require('../cli/planner.cjs');
const { select } = require('../cli/scope.cjs');
const P = require('../src/core.js');
const { tasks, fixture } = require('./tasks.cjs');
const { variants, decode } = require('./protocol.cjs');
const { score } = require('./score.cjs');

function evaluate(dir) {
  const base = score(dir, false);
  assert.equal(base.stats.rounds, 3);
  const input = readFileSync(path.join(dir, 'responses.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  const results = {};
  for (const arm of variants) {
    const data = tasks().map((task) => {
      const { p, truth } = fixture(task);
      const frames = P.frames(p),
        key = (sel) => truth.filter((_, i) => sel.has(frames[i])).map((t) => t.key);
      const responses = input.filter((r) => r.variant === arm && r.id === task.id).map((r) => r.reply);
      const expected = truth.filter((t) => t.edit).map((t) => t.key);
      let chosen, source;
      if (!frames.some(P.candidate)) {
        chosen = [];
        source = 'no_candidates';
      } else if (arm === 'scope') {
        if (responses.every(Boolean)) {
          const decision = consensus(p, responses);
          if (decision.filter) {
            chosen = key(select(p, decision.filter));
            source = 'agree_' + decision.voting.agreed;
          }
        }
      } else {
        const votes = new Map();
        for (const rep of responses) {
          if (!rep) continue;
          let sel;
          try {
            sel = decode(arm, p, rep);
          } catch {
            continue;
          }
          const safe = key(new Set([...sel].filter(P.candidate)));
          const k = JSON.stringify(safe);
          votes.set(k, (votes.get(k) || 0) + 1);
          if (votes.get(k) > 1) {
            chosen = safe;
            source = 'agree_' + votes.get(k);
          }
        }
      }
      return {
        id: task.id,
        source: source || 'review',
        expected,
        chosen,
        correct: JSON.stringify(chosen) === JSON.stringify(expected),
      };
    });
    results[arm] = {
      correct: data.filter((r) => r.correct).length,
      review: data.filter((r) => !r.chosen).length,
      wrong: data.filter((r) => r.chosen && !r.correct).length,
      preflight: data.filter((r) => r.source === 'no_candidates').length,
      data,
    };
  }
  return results;
}
if (require.main === module) console.log(JSON.stringify(evaluate(process.argv[2]), null, 2));
module.exports = { evaluate };
