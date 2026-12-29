'use strict';
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const P = require('../src/core.js');
const scope = require('./scope.cjs');
const intent = require('./intent.cjs');
const small = require('./small.cjs');
const { complete } = require('./model.cjs');
const { check, json, writeNew } = require('./io.cjs');
const { save } = require('./input.cjs');
const { align, inspect, response } = require('./report.cjs');

// Include the actual RGBA, not just the 32-bit preview fingerprint. Never
// infer that a plan applies to a replacement with the same filenames.
function signature(p) {
  const hash = createHash('sha256');
  hash.update(JSON.stringify([p.name, p.fps, p.base.x, p.base.y]));
  for (const a of p.actions) {
    const s = a.source;
    hash.update(JSON.stringify([a.name, s.type, s.name, s.width, s.height, s.cols, s.rows, a.frames.length]));
    for (const f of a.frames) {
      hash.update(JSON.stringify([f.id, f.w, f.h, f.anchor.x, f.anchor.y, f.manual, f.state]));
      hash.update(f.data);
    }
  }
  return hash.digest('hex');
}
function prepare(p, request, filter) {
  const { project, changes } = align(p, scope.select(p, filter));
  const plan = { format: 'SpriteProofPlan/1', source: signature(p), request, filter, changes };
  // A checksum detects stale data and accidental edits. It does not confer authority.
  plan.digest = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  return { plan, project };
}
function replay(p, supplied) {
  check(
    supplied?.format === 'SpriteProofPlan/1' &&
      typeof supplied.request === 'string' &&
      supplied.request.trim() &&
      supplied.request.length <= 1500,
    'PLAN',
    'Expected a SpriteProofPlan/1 file.'
  );
  check(
    supplied.source === signature(p),
    'STALE_PLAN',
    'Source changed since preview. Inspect and plan again.'
  );
  const next = prepare(p, supplied.request, supplied.filter);
  check(isDeepStrictEqual(next.plan, supplied), 'PLAN_CHANGED', 'Plan differs from the recomputed preview.');
  return next;
}
// Compare actual frame sets, not JSON spelling. Never merge competing plans.
function consensus(p, replies, strict = false) {
  check(
    replies.length === 3 && new Set(replies.map((r) => r.model)).size === 1,
    'MODEL_CHANGED',
    'Expected three responses from one model.'
  );
  const votes = new Map();
  let invalid = 0;
  for (const reply of replies) {
    let filter;
    try {
      filter = strict ? scope.interpret(p, reply) : intent.readFilter(p, reply).filter;
    } catch (e) {
      if (!['MODEL_STOP', 'MODEL_JSON', 'SCOPE'].includes(e.code)) throw e;
      invalid++;
      continue;
    }
    const selected = scope.select(p, filter);
    const key = JSON.stringify(P.frames(p).flatMap((f, i) => (selected.has(f) ? [i] : [])));
    const vote = votes.get(key) || { filter, count: 0 };
    vote.count++;
    votes.set(key, vote);
  }
  const winner = [...votes.values()].find((v) => v.count >= 2);
  return { filter: winner?.filter, voting: { calls: 3, invalid, agreed: winner?.count ?? 0 } };
}
async function preview(p, options) {
  const { request, out, strategy = 'hybrid' } = options;
  check(
    ['hybrid', 'local', 'model', 'small'].includes(strategy),
    'USAGE',
    'Expected --strategy hybrid, local, small or model.'
  );
  check(
    !(['small', 'local'].includes(strategy) && options.consensus),
    'USAGE',
    'Use --consensus with hybrid or model only.'
  );
  const messages = scope.messages(p, request);
  let match = strategy === 'model' ? null : intent.resolve(p, request);
  const available = P.frames(p).some(P.candidate);
  let directionReply;
  if (available && !match && strategy === 'small') {
    const offer = small.offer(p, request);
    if (!offer) match = { route: 'review', reason: 'outside_direction_scope' };
    else {
      directionReply = await complete(offer.messages);
      match = small.choose(offer, directionReply);
    }
  }
  let model,
    filter,
    voting,
    route = 'model';
  if (!available) {
    route = 'no_candidates';
    voting = { calls: 0, reason: 'no_candidates' };
    filter = { include: [], exclude: [] };
  } else if (match?.route === 'review' || (!match && strategy === 'local')) {
    const reason = match?.reason ?? 'no_local_match';
    return response('plan', 'review', {
      route: 'review',
      request,
      previewOnly: true,
      plannedFrames: 0,
      model: directionReply?.model,
      strategy,
      voting: { calls: directionReply ? 1 : 0, reason },
      changes: [],
      summary: { errors: 0, warnings: 1, findings: 1 },
      issues: [
        {
          code: reason,
          severity: 'warning',
          canAutoFix: false,
          message: 'Read only, unsupported or ambiguous. No plan written.',
        },
      ],
      nextSteps: ['Check the request or use explicit frame ranges. No anchors changed.'],
    });
  } else if (match) {
    route = match.route;
    model = directionReply?.model;
    filter = match.filter;
    voting = directionReply ? { calls: 1, reason: 'direction_only' } : { calls: 0, reason: 'local_rule' };
  } else if (options.consensus) {
    const replies = [];
    for (let i = 0; i < 3; i++) replies.push(await complete(messages, { temperature: 0.5 }));
    model = replies[0].model;
    ({ filter, voting } = consensus(p, replies, strategy === 'model'));
    route = 'consensus';
    if (!filter)
      return response('plan', 'review', {
        previewOnly: true,
        plannedFrames: 0,
        model,
        voting,
        request,
        changes: [],
        summary: { errors: 0, warnings: 1, findings: 1 },
        issues: [
          {
            code: 'disagreement',
            severity: 'warning',
            canAutoFix: false,
            message: 'No two valid answers selected the same frames. No plan written.',
          },
        ],
        nextSteps: ['Clarify the requested range or select frames in the editor.'],
      });
  } else {
    const reply = await complete(messages);
    model = reply.model;
    if (strategy === 'model') filter = scope.interpret(p, reply);
    else ({ filter, route } = intent.readFilter(p, reply));
    voting = { calls: 1 };
  }
  const { plan, project } = prepare(p, request, filter);
  const output = out ? writeNew(out, JSON.stringify(plan, null, 2) + '\n') : undefined;
  const report = inspect(p, 'plan', {
    output,
    strategy,
    route,
    model,
    voting,
    scope: filter,
    request,
    changes: plan.changes,
    previewOnly: true,
    plannedFrames: plan.changes.length,
    afterPreview: inspect(project, 'inspect').summary,
  });
  report.nextSteps = plan.changes.length
    ? ['Check the exact proposed frames against the request before applying to a new project.']
    : ['No changes proposed. Confirm the request and contact annotations.'];
  return report;
}
function apply(p, options) {
  check(options.plan && options.out, 'USAGE', 'Use --plan FILE and --out NEW.spriteproof.json.');
  const { project, plan } = replay(p, json(options.plan));
  const output = plan.changes.length ? save(project, options.out) : undefined;
  const report = inspect(project, 'apply', {
    output,
    changes: plan.changes,
    changedFrames: plan.changes.length,
  });
  if (!output) report.nextSteps = ['Empty selection. Nothing was written.'];
  return report;
}
module.exports = { prepare, replay, preview, apply, consensus };
