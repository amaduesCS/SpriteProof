const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/core.js');

// A two-legged silhouette, with transparent margins and a variable baseline.
function fixture(id = 'a.png', h = 104, bottom = h - 6, color = 100) {
  const w = 24,
    data = new Uint8Array(w * h * 4);
  for (let y = bottom - 11; y < bottom; y++)
    for (let x = 4; x < 20; x++) {
      if (y >= bottom - 3 && x >= 9 && x < 15) continue;
      data.set([color, 100, 100, 255], (y * w + x) * 4);
    }
  return {
    id,
    w,
    h,
    info: P.analyze(data, w, h),
    state: 'ground',
    anchor: { x: 12, y: 98 },
    manual: false,
    data,
  };
}
function action(...frames) {
  return { name: 'Idle', source: { type: 'sequence' }, frames };
}
function project(...frames) {
  const p = P.project('Case', action(...frames));
  return { ...p, actions: [action(...frames)] };
}
test('104 → 92: the raw gap is +12 and the aligned gap is 0', () => {
  const a = fixture(),
    b = fixture('b.png', 92);
  assert.deepEqual(a.info.bounds, { left: 4, top: 87, right: 20, bottom: 98 });
  assert.equal(P.gap(b), 12);
  assert.ok(P.candidate(b));
  const result = P.snap(b);
  assert.deepEqual(result.anchor, { x: 12, y: 86 });
  assert.equal(P.gap(result), 0);
  assert.equal(P.gap(b), 12);
  assert.equal(P.gap({ ...a, anchor: { x: 0, y: 90 } }), -8);
});
test('project starts in review, using the first nonempty frame as reference', () => {
  const blank = fixture();
  blank.info = P.analyze(new Uint8Array(24 * 104 * 4), 24, 104);
  const p = P.project('Project', action(blank, fixture('b.png', 92)));
  assert.deepEqual(p.base, { x: 12, y: 86 });
  assert.ok(P.frames(p).every((f) => f.state === 'review' && !P.canSnap(f)));
  assert.throws(() => P.project('Blank', action(blank)), /emptySet/);
  assert.deepEqual(P.issues(blank), ['empty']);
  assert.equal(P.gap(blank), null);
});
test('no snapping of intentional lift, unknown contact or ambiguous evidence', () => {
  for (const state of ['air', 'review']) {
    const f = { ...fixture('b.png', 92), state };
    assert.equal(P.snap(f), f);
    assert.ok(!P.candidate(f));
    assert.ok(!P.issues(f).includes('offset'));
  }
  const f = fixture();
  f.data[(100 * f.w + 11) * 4 + 3] = 3;
  f.info = P.analyze(f.data, f.w, f.h);
  assert.ok(f.info.uncertain);
  assert.deepEqual(P.issues(f), ['weak', 'offset']);
  assert.equal(P.snap(f), f);
});
test('pixels on any edge are retained and marked as a clipping risk', () => {
  const f = fixture();
  f.data[3] = 1;
  f.data[f.data.length - 1] = 1;
  f.info = P.analyze(f.data, f.w, f.h);
  assert.deepEqual(f.info.edges, ['left', 'top', 'right', 'bottom']);
  assert.equal(f.info.bounds.bottom, 104);
  assert.ok(!P.canSnap(f));
});
test('manual edits are protected from batch changes but can be aligned explicitly', () => {
  const f = { ...fixture(), manual: true, anchor: { x: 8, y: 103 } };
  assert.equal(P.candidate(f), false);
  assert.deepEqual(P.snap(f).anchor, { x: 8, y: 98 });
});
test('reimport preserves contact and manual anchors but measures new pixels', () => {
  const old = fixture(),
    second = fixture('b.png', 92);
  second.anchor = { x: 13, y: 85 };
  second.manual = true;
  second.state = 'air';
  const b = P.replace(
    action(old, second),
    action(fixture('a.png', 104, 97, 150), fixture('b.png', 92, 82, 200))
  );
  assert.equal(P.gap(b.frames[0]), 1);
  assert.deepEqual(b.frames[1].anchor, second.anchor);
  assert.notEqual(b.frames[1].anchor, second.anchor);
  assert.equal(b.frames[1].state, 'air');
  assert.equal(b.frames[1].manual, true);
  assert.equal(P.gap(b.frames[1]), 3);
  assert.equal(P.gap(second), -1);
});
test('reimport rejects ambiguous identity, count, order, resize and moved empty slots', () => {
  const a = fixture(),
    b = fixture('b.png', 104, 90),
    old = action(a, b);
  const reject = (incoming, reason) => assert.throws(() => P.replace(old, incoming), reason);
  reject(action(a), /count/);
  reject(action(b, a), /order/);
  reject(action(a, { ...b, id: 'B.PNG' }), /identity/);
  reject({ ...old, name: 'Jump' }, /identity/);
  reject(action(a, { ...b, id: 'A.PNG' }), /duplicate/);
  reject(action(a, fixture('b.png', 92)), /resize/);
  reject(action({ ...b, id: a.id }, { ...a, id: b.id }), /swap/);
  reject(action(a, { ...b, info: { bounds: null } }), /blankChange/);
  assert.deepEqual(old.frames, [a, b]);
});
test('grid identity includes sheet, row, column, layout and dimensions', () => {
  const cells = P.grid('fx.png', 48, 208, 2, 2);
  assert.deepEqual(cells[3], { id: 'fx.png#2,2', sx: 24, sy: 104, w: 24, h: 104 });
  const a = action(...cells.map((c) => fixture(c.id)));
  a.source = { type: 'grid', name: 'fx.png', width: 48, height: 208, cols: 2, rows: 2 };
  assert.equal(P.replace(a, a).frames.length, 4);
  assert.throws(() => P.replace(a, { ...a, source: { type: 'sequence' } }), /layout/);
  assert.throws(() => P.grid('x', 97, 100, 4, 2), /grid/);
  assert.throws(() => P.grid('x', 32, 32, 0, 1), /grid/);
  assert.throws(() => P.grid('x', 400, 400, 20, 20), /grid/);
});
test('atlas cells preserve both source rectangles and out-of-bounds anchors', () => {
  const p = project(fixture(), fixture('b.png', 92), fixture('c.png', 70));
  p.actions[0].frames[1].anchor = { x: -7, y: 111 };
  p.actions[0].frames[2].anchor = { x: 29, y: -3 };
  const meta = P.plan(p);
  const occupied = new Set();
  for (const f of meta.actions[0].frames) {
    const r = f.rect,
      d = f.offset;
    assert.equal(d.x + f.anchor.x, meta.pivot.x);
    assert.equal(d.y + f.anchor.y, meta.pivot.y);
    assert.ok(d.x >= 2 && d.y >= 2);
    assert.ok(d.x + f.size.w <= r.w - 2 && d.y + f.size.h <= r.h - 2);
    assert.ok(r.x + r.w <= meta.atlas.width && r.y + r.h <= meta.atlas.height);
    assert.equal(meta.pivot.y - d.y - f.bounds.bottom, f.gap);
    assert.equal(p.base.y - f.bounds.bottom, f.beforeGap);
    occupied.add(JSON.stringify(r));
  }
  assert.equal(occupied.size, 3);
});
test('unpackable sheets fail before allocating an atlas', () => {
  const p = project(fixture(), fixture('b.png'));
  p.actions[0].frames[0].anchor.x = 4096;
  p.actions[0].frames[1].anchor.x = -4096;
  assert.throws(() => P.plan(p), /atlasSize/);
});
test('invalid dimensions, malformed anchors, duplicate names and unknown states fail closed', () => {
  const p = project(fixture());
  assert.throws(() => P.dimensions(0, 50), /size/);
  assert.throws(() => P.dimensions(65535, 65535), /size/);
  assert.throws(() => P.validate({ ...p, base: { x: 0.1, y: 9 } }), /format/);
  assert.throws(() => P.validate({ ...p, fps: 999 }), /format/);
  assert.throws(() => P.validate({ ...p, actions: [...p.actions, action(fixture())] }), /duplicate/);
  assert.throws(() => P.validate({ ...p, actions: [action({ ...fixture(), state: 'maybe' })] }), /format/);
});
