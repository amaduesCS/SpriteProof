'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
const { version } = require('../package.json');
const P = require('../src/core.js');

function response(command, status, detail) {
  return {
    format: 'SpriteProofReport/1',
    version,
    command,
    status,
    exitCode: status === 'error' ? 2 : status === 'pass' ? 0 : 1,
    ...detail,
  };
}
function blocked(f) {
  if (!f.info.bounds) return 'empty';
  if (f.state !== 'ground') return f.state;
  if (f.manual) return 'manual';
  if (f.info.uncertain) return f.info.edges.length ? 'edge' : 'weak';
  return null;
}
function describe(f, base, index) {
  const canAutoFix = P.candidate(f);
  const issues = P.issues(f).map((code) => ({
    code,
    severity: ['offset', 'empty'].includes(code) ? 'error' : 'warning',
    canAutoFix: code === 'offset' && canAutoFix,
  }));
  return {
    index,
    id: f.id,
    width: f.w,
    height: f.h,
    state: f.state,
    manual: f.manual,
    anchor: f.anchor,
    bounds: f.info.bounds,
    edges: f.info.edges,
    beforeGap: P.gap(f, base),
    gap: P.gap(f),
    canAutoFix,
    protectedBy: blocked(f),
    issues,
  };
}
function summary(issues) {
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;
  return { findings: errors + warnings, errors, warnings };
}
function status(s) {
  return s.errors ? 'fail' : s.warnings ? 'review' : 'pass';
}
function inspect(p, command, extra = {}) {
  const actions = p.actions.map((a) => ({
    name: a.name,
    source: a.source,
    frames: a.frames.map((f, i) => describe(f, p.base, i)),
  }));
  const frames = actions.flatMap((a) => a.frames);
  const issues = frames.flatMap((f) => f.issues);
  const counts = {
    actions: actions.length,
    frames: frames.length,
    ...summary(issues),
    flaggedFrames: frames.filter((f) => f.issues.length).length,
    autoFixable: frames.filter((f) => f.canAutoFix).length,
    review: frames.filter((f) => f.state === 'review').length,
    air: frames.filter((f) => f.state === 'air').length,
    manual: frames.filter((f) => f.manual).length,
  };
  const nextSteps = [];
  if (counts.review)
    nextSteps.push(
      'Confirm contact per frame in SpriteProof or supply a trusted SpriteProofConfig/1. Leave intentional lifts airborne.'
    );
  if (issues.some((i) => ['edge', 'weak', 'empty'].includes(i.code)))
    nextSteps.push(
      'Inspect empty, clipped or ambiguous frames in the source art. Fix the source or position manually.'
    );
  if (issues.some((i) => i.code === 'offset' && !i.canAutoFix))
    nextSteps.push('Review protected offsets manually.');
  if (counts.autoFixable) nextSteps.push('If authorized, run align with --ground and a new --out path.');
  return response(command, status(counts), {
    name: p.name,
    fps: p.fps,
    base: p.base,
    summary: counts,
    actions,
    nextSteps,
    ...extra,
  });
}
function align(p, selected) {
  const changes = [];
  const actions = p.actions.map((a) => ({
    ...a,
    frames: a.frames.map((f) => {
      if (!P.candidate(f) || (selected && !selected.has(f))) return f;
      const next = P.snap(f);
      changes.push({
        action: a.name,
        id: f.id,
        from: f.anchor,
        to: next.anchor,
        gapBefore: P.gap(f),
        gapAfter: P.gap(next),
      });
      return next;
    }),
  }));
  return { project: { ...p, actions }, changes };
}

// Compare stable identities and their order independently. A palette edit at
// the same index is distinct from a known pose moving under another name.
function compare(a, b, acceptArt = false) {
  const changes = [];
  const add = (code, before, after, action, id, severity = 'error') => {
    changes.push({ code, severity, action, id, before, after, canAutoFix: false });
  };
  if (!equal(a.base, b.base)) add('base', a.base, b.base);
  if (a.fps !== b.fps) add('fps', a.fps, b.fps);
  const left = a.actions.map((x) => x.name),
    right = b.actions.map((x) => x.name);
  if (!equal(left, right))
    add(
      left.length === right.length && left.every((n) => right.includes(n)) ? 'action_order' : 'actions',
      left,
      right
    );
  let pixelChangedFrames = 0;
  for (const old of a.actions) {
    const name = old.name,
      now = b.actions.find((x) => x.name === name);
    if (!now) continue;
    if (!equal(old.source, now.source)) add('layout', old.source, now.source, name);
    const orig = old.frames.map((f) => f.id),
      ids = now.frames.map((f) => f.id);
    if (orig.length !== ids.length) add('count', orig.length, ids.length, name);
    if (!equal(orig, ids))
      add(
        orig.length === ids.length && orig.every((id) => ids.includes(id)) ? 'order' : 'identity',
        orig,
        ids,
        name
      );
    for (const f of old.frames) {
      const g = now.frames.find((x) => x.id === f.id);
      if (!g) continue;
      if (f.w !== g.w || f.h !== g.h) add('resize', [f.w, f.h], [g.w, g.h], name, f.id);
      for (const field of ['anchor', 'state', 'manual']) {
        if (!equal(f[field], g[field])) add(field, f[field], g[field], name, f.id);
      }
      if (!equal(f.info.bounds, g.info.bounds))
        add(
          'bounds',
          f.info.bounds,
          g.info.bounds,
          name,
          f.id,
          !!f.info.bounds !== !!g.info.bounds ? 'error' : 'warning'
        );
      if (P.gap(f) !== P.gap(g)) add('gap', P.gap(f), P.gap(g), name, f.id);
      if (!f.data.equals(g.data)) {
        pixelChangedFrames++;
        const match = old.frames.find((x) => x.w === g.w && x.h === g.h && x.data.equals(g.data));
        if (match) add('swap', match.id, f.id, name, f.id);
        else add('art', f.info.fingerprint, g.info.fingerprint, name, f.id, acceptArt ? 'info' : 'warning');
      }
    }
  }
  const counts = {
    ...summary(changes),
    oldFrames: P.frames(a).length,
    newFrames: P.frames(b).length,
    pixelChangedFrames,
  };
  return response('compare', status(counts), {
    summary: counts,
    changes,
    nextSteps:
      pixelChangedFrames && !acceptArt
        ? ['Review changed poses visually. --accept-art acknowledges new pixels only.']
        : [],
  });
}

function human(r) {
  if (r.help) return r.help;
  if (r.command === 'version') return 'SpriteProof ' + r.version;
  if (r.error) return 'SpriteProof [' + r.error.code + '] ' + r.error.message;
  const s = r.summary || {};
  const lines = ['SpriteProof ' + r.version + ' · ' + r.command + ' · ' + r.status.toUpperCase()];
  if (r.previewOnly) {
    lines.push('PREVIEW ONLY · ' + r.plannedFrames + ' proposed change(s). Source unchanged.');
    if (r.route) lines.push('Route: ' + r.route);
    if (r.scope) lines.push('Selection: ' + JSON.stringify(r.scope));
    if (r.voting) lines.push('Model checks: ' + JSON.stringify(r.voting));
  }
  if (r.command === 'apply' && !r.changedFrames) lines.push('Empty selection. Nothing written.');
  if (s.frames !== undefined)
    lines.push(s.actions + ' actions / ' + s.frames + ' frames / ' + s.autoFixable + ' auto-fixable');
  if (s.errors !== undefined) lines.push(s.errors + ' errors / ' + s.warnings + ' warnings');
  for (const a of r.actions || [])
    for (const f of a.frames)
      if (f.issues.length)
        lines.push(
          a.name +
            '/' +
            f.id +
            '  ' +
            f.issues.map((i) => i.code).join(', ') +
            (f.gap === null ? '' : '  gap ' + f.gap + ' px') +
            '  ' +
            (f.canAutoFix ? 'auto' : f.protectedBy || 'check')
        );
  for (const c of r.changes || [])
    lines.push(
      [c.action, c.id].filter(Boolean).join('/') +
        '  ' +
        (c.code || 'anchor') +
        '  ' +
        JSON.stringify(c.from ?? c.before) +
        ' → ' +
        JSON.stringify(c.to ?? c.after)
    );
  for (const i of r.issues || []) lines.push(i.code + '  ' + i.message);
  if (r.verification)
    lines.push('Consistency: ' + (r.verification.ok ? 'OK' : 'FAILED') + ' · ' + r.verification.mode);
  if (r.output) lines.push('Written: ' + r.output);
  return [...lines, ...(r.nextSteps || [])].join('\n');
}
module.exports = { response, inspect, compare, align, human };
