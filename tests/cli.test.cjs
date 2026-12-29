'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path'),
  os = require('node:os'),
  fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { encode, decode } = require('../cli/io.cjs');
const root = path.join(__dirname, '..');
const cli = path.join(root, 'bin/spriteproof');
const ex = path.join(root, 'examples');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spriteproof CLI '));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const here = (f) => path.join(tmp, f);
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const write = (f, obj) => fs.writeFileSync(f, JSON.stringify(obj));
function exec(entry, expected, args) {
  const r = spawnSync(process.execPath, [entry, ...args, '--json'], {
    cwd: tmp,
    encoding: 'utf8',
    timeout: 60000,
    maxBuffer: 8 * 1024 * 1024,
  });
  assert.equal(r.error, undefined);
  assert.equal(r.stderr, '', r.stderr);
  const result = JSON.parse(r.stdout);
  assert.equal(r.status, expected, JSON.stringify(result).slice(0, 700));
  assert.equal(result.exitCode, r.status);
  assert.equal(result.format, 'SpriteProofReport/1');
  assert.equal(result.version, require('../package.json').version);
  assert.equal(result.status === 'error', expected === 2);
  return result;
}
const run = (expected, ...args) => exec(cli, expected, args);
function fixed(filename) {
  return run(0, 'align', '@demo', '--ground', '--out', filename).output;
}
function copyFrames(dir, name = 'Walk') {
  const folder = here(dir);
  fs.cpSync(path.join(ex, name), folder, { recursive: true });
  return folder;
}
test('help, version and parse errors always produce one JSON document', () => {
  assert.match(run(0, '--help').help, /inspect/);
  assert.equal(run(0, '--version').command, 'version');
  for (const args of [
    ['bad'],
    ['inspect'],
    ['inspect', '@demo', '--unknown'],
    ['inspect', '@demo', '--out', 'f', '--out', 'g'],
    ['align', '@demo'],
    ['export', '@demo', '--engine', 'unity'],
    ['inspect', 'missing'],
    ['verify', 'missing'],
  ]) {
    assert.ok(run(2, ...args).error.code);
  }
});
test('the Skill launcher works outside the checkout, including via symlink', () => {
  let skill = path.join(root, 'skills/spriteproof');
  if (process.platform !== 'win32') {
    fs.symlinkSync(skill, here('external skill'), 'dir');
    skill = here('external skill');
  }
  const launcher = path.join(skill, 'scripts/spriteproof.cjs');
  const report = exec(launcher, 1, ['inspect', '@demo']);
  assert.deepEqual(report, read(path.join(root, 'docs/inspect-demo.json')));
  assert.equal(report.summary.autoFixable, 7);
  assert.equal(report.actions[1].frames[0].gap, 12);
  assert.equal(report.actions[1].frames[0].issues[0].severity, 'error');
  assert.ok(!fs.existsSync(here('Ember.aligned.spriteproof.json')));
});
test('safe alignment is idempotent, preserves all RGBA bytes, air and manual anchors', () => {
  const source = run(1, 'inspect', '@demo', '--out', 'original.spriteproof.json').output;
  const r = run(0, 'align', source, '--ground', '-o', 'fixed.spriteproof.json');
  assert.equal(r.changedFrames, 7);
  assert.ok(r.changes.every((c) => c.gapBefore === 12 && c.gapAfter === 0 && c.from.x === c.to.x));
  assert.equal(r.actions[0].frames[1].anchor.x, 49);
  assert.equal(r.actions[1].frames[3].gap, 5);
  const repeat = run(0, 'align', r.output, '--ground', '--out', 'second.spriteproof.json');
  assert.equal(repeat.changedFrames, 0);
  assert.deepEqual(read(r.output), read(repeat.output));
  const original = read(source),
    next = read(r.output);
  original.actions.forEach((a, i) =>
    a.frames.forEach((f, j) => {
      assert.equal(f.canvas, next.actions[i].frames[j].canvas);
      const data = decode(Buffer.from(f.canvas.split(',')[1], 'base64'));
      assert.deepEqual(data, decode(fs.readFileSync(path.join(ex, a.name, f.id))));
    })
  );
  const locked = original.actions[1].frames[1];
  locked.manual = true;
  locked.anchor = { x: 40, y: 99 };
  write(here('locked.json'), original);
  const lockedRun = run(1, 'align', 'locked.json', '--ground', '--out', 'protected.spriteproof.json');
  assert.equal(lockedRun.changedFrames, 6);
  assert.equal(lockedRun.actions[1].frames[1].protectedBy, 'manual');
  assert.deepEqual(lockedRun.actions[1].frames[1].anchor, locked.anchor);
});
test('flat, grouped and grid inputs default to review and never guess ground', () => {
  copyFrames('groups/Walk');
  copyFrames('groups/Idle', 'Idle');
  const raw = run(1, 'inspect', 'groups');
  assert.equal(raw.summary.review, 12);
  assert.equal(raw.summary.autoFixable, 0);
  assert.deepEqual(
    raw.actions.map((a) => a.name),
    ['Idle', 'Walk']
  );
  assert.equal(raw.actions[1].frames[0].gap, 12);
  const unchanged = run(1, 'align', 'groups', '--ground');
  assert.equal(unchanged.changedFrames, 0);
  assert.ok(fs.existsSync(unchanged.output));
  assert.deepEqual(read(unchanged.output).actions[1].frames[0].anchor, { x: 48, y: 98 });
  const sheet = path.join(ex, 'walk-grid.png');
  const grid = run(1, 'inspect', sheet, '--grid', '4x2', '--out', 'grid.spriteproof.json');
  assert.equal(grid.summary.frames, 8);
  assert.equal(grid.actions[0].frames[4].id, 'walk-grid.png#2,1');
  assert.equal(grid.actions[0].frames[3].gap, 5);
  run(2, 'inspect', sheet, '--grid', '5x1');
  const replay = run(
    1,
    'reimport',
    'grid.spriteproof.json',
    sheet,
    '--action',
    'Default',
    '--accept-art',
    '--out',
    'grid2.spriteproof.json'
  );
  assert.equal(replay.reimport.pixelChangedFrames, 0);
  assert.deepEqual(read(grid.output), read(replay.output));
});
test('annotation IDs must match exactly, bad grid, contact and anchor data are rejected', () => {
  const spec = read(path.join(ex, 'ember.json'));
  const check = () => run(2, 'inspect', ex, '--config', 'annotations.json');
  write(here('annotations.json'), spec);
  assert.equal(run(1, 'inspect', ex, '--config', 'annotations.json').summary.autoFixable, 7);
  for (const state of [
    { id: 'x', state: 'ground' },
    { id: 'idle_01.png', state: 'typo' },
    { id: 'idle_01.png', anchor: { x: 10 } },
    { id: 'idle_01.png', manual: true },
  ]) {
    spec.actions[0].frames[0] = state;
    write(here('annotations.json'), spec);
    check();
  }
  spec.actions[0].path = '..';
  write(here('annotations.json'), spec);
  assert.equal(check().error.code, 'CONFIG');
});
test('empty, clipped and detached pixels are reported and kept', () => {
  const rgba = Buffer.alloc(24 * 24 * 4);
  const dir = here('risks');
  fs.mkdirSync(dir);
  const put = (name) => fs.writeFileSync(path.join(dir, name), encode(rgba, 24, 24));
  put('1.png');
  assert.equal(run(1, 'inspect', dir).actions[0].frames[0].gap, null);
  for (let y = 5; y < 15; y++) for (let x = 6; x < 17; x++) rgba[(y * 24 + x) * 4 + 3] = 255;
  rgba[16 * 24 * 4 + 3] = 255;
  put('2.png');
  rgba[16 * 24 * 4 + 3] = 0;
  rgba[(19 * 24 + 9) * 4 + 3] = 5;
  put('10.png');
  const frames = ['1.png', '2.png', '10.png'].map((id) => ({ id, state: 'ground' }));
  write(here('risks.json'), {
    format: 'SpriteProofConfig/1',
    actions: [{ name: 'Test', path: 'risks', frames }],
  });
  const result = run(1, 'align', 'risks.json', '--ground', '--out', 'risks.spriteproof.json');
  assert.equal(result.changedFrames, 0);
  assert.deepEqual(
    result.actions[0].frames.map((f) => f.protectedBy),
    ['empty', 'edge', 'weak']
  );
  run(1, 'export', result.output, '--out', 'review-build');
  assert.equal(run(1, 'verify', 'review-build').verification.ok, true);
});
test('invalid and truncated PNGs, forged and malformed projects fail without output', () => {
  const bytes = fs.readFileSync(path.join(ex, 'Idle/idle_01.png'));
  const badCRC = Buffer.from(bytes);
  badCRC[badCRC.length - 1] ^= 1;
  for (const data of [Buffer.from('abc'), bytes.subarray(0, -12), badCRC]) {
    fs.writeFileSync(here('broken.png'), data);
    assert.equal(run(2, 'inspect', 'broken.png', '--out', 'no.spriteproof.json').error.code, 'PNG');
    assert.ok(!fs.existsSync(here('no.spriteproof.json')));
  }
  fs.writeFileSync(here('bad.json'), '{');
  assert.equal(run(2, 'inspect', 'bad.json').error.code, 'JSON');
  const p = read(fixed('forge.spriteproof.json'));
  const f = p.actions[0].frames[0];
  f.info = { bounds: null };
  write(here('forged.json'), p);
  assert.equal(run(0, 'inspect', 'forged.json').actions[0].frames[0].gap, 0);
  f.w++;
  write(here('forged.json'), p);
  run(2, 'inspect', 'forged.json');
  f.canvas = 'https://invalid.example/test.png';
  write(here('forged.json'), p);
  run(2, 'inspect', 'forged.json');
});
test('existing projects, raw PNGs, output folders and dangling links are never overwritten', () => {
  const file = fixed('preserve.spriteproof.json');
  const before = fs.readFileSync(file);
  assert.equal(run(2, 'align', file, '--ground', '--out', file).error.code, 'EEXIST');
  assert.deepEqual(fs.readFileSync(file), before);
  const dir = copyFrames('keep'),
    image = path.join(dir, 'walk_01.png'),
    orig = fs.readFileSync(image);
  run(2, 'inspect', dir, '--out', image);
  run(2, 'export', file, '--out', dir);
  assert.deepEqual(fs.readFileSync(image), orig);
  assert.equal(fs.readdirSync(dir).length, 8);
  if (process.platform !== 'win32') {
    fs.symlinkSync(here('never'), here('link.spriteproof.json'));
    run(2, 'inspect', '@demo', '--out', 'link.spriteproof.json');
    assert.ok(!fs.existsSync(here('never')));
  }
});
test('reimport requires approval, preserves anchors and detects swaps under unchanged names', () => {
  const old = fixed('first.spriteproof.json');
  const next = path.join(ex, 'Walk-v2');
  const args = ['reimport', old, next, '--action', 'Walk', '--out', 'new.spriteproof.json'];
  run(2, ...args);
  const r = run(0, ...args, '--accept-art');
  assert.equal(r.reimport.pixelChangedFrames, 8);
  assert.equal(r.actions[1].frames[3].gap, 5);
  assert.equal(run(1, 'compare', old, r.output).status, 'review');
  assert.equal(run(0, 'compare', old, r.output, '--accept-art').summary.warnings, 0);
  const again = run(
    0,
    'reimport',
    r.output,
    next,
    '--action',
    'Walk',
    '--out',
    'again.spriteproof.json',
    '--accept-art'
  );
  assert.deepEqual(read(r.output), read(again.output));
  const dir = copyFrames('swapped');
  const a = path.join(dir, 'walk_01.png'),
    b = path.join(dir, 'walk_02.png');
  const one = fs.readFileSync(a);
  fs.copyFileSync(b, a);
  fs.writeFileSync(b, one);
  assert.ok(
    run(1, 'compare', path.join(ex, 'Walk'), dir, '--accept-art').changes.some((c) => c.code === 'swap')
  );
  const no = ['reimport', old, dir, '--action', 'Walk', '--out', 'blocked.spriteproof.json', '--accept-art'];
  assert.equal(run(1, ...no).issues[0].code, 'swap');
  fs.writeFileSync(a, encode(Buffer.alloc(12 * 12 * 4), 12, 12));
  assert.equal(run(1, ...no).issues[0].code, 'resize');
  fs.unlinkSync(a);
  assert.equal(run(1, ...no).issues[0].code, 'count');
  assert.ok(!fs.existsSync(here('blocked.spriteproof.json')));
});
test('compare detects action and frame order, count, size, state and manual anchor changes', () => {
  const old = fixed('compare.spriteproof.json');
  const check = (fn, code) => {
    const p = read(old);
    fn(p, p.actions[0].frames);
    write(here('modified.json'), p);
    const r = run(1, 'compare', old, 'modified.json', '--accept-art');
    assert.ok(
      r.changes.some((c) => c.code === code),
      code
    );
  };
  check((p) => p.actions.reverse(), 'action_order');
  check((p, f) => f.reverse(), 'order');
  check((p, f) => f.pop(), 'count');
  check((p, f) => f[1].anchor.x++, 'anchor');
  check((p, f) => (f[1].state = 'air'), 'state');
  check((p, f) => (f[1].manual = false), 'manual');
  check((p, f) => {
    const slot = f[0];
    f[0] = { ...p.actions[1].frames[0], id: slot.id };
  }, 'resize');
});
test('verify reconstructs source pixels and catches digest, layout, metadata and padding edits', () => {
  const file = fixed('against.spriteproof.json');
  const folder = run(0, 'export', file, '--out', 'atlas-only').output;
  assert.deepEqual(fs.readdirSync(folder).sort(), ['atlas.png', 'spriteproof.json']);
  const valid = run(0, 'verify', folder, '--against', file);
  assert.equal(valid.verification.ok, true);
  assert.equal(valid.verification.integrity, 'checked');
  assert.ok(run(1, 'verify', folder, '--against', '@demo').issues.some((i) => i.code === 'source_mismatch'));
  const manifest = path.join(folder, 'spriteproof.json'),
    png = path.join(folder, 'atlas.png');
  const meta = read(manifest);
  const pixels = decode(fs.readFileSync(png)),
    original = Buffer.from(pixels);
  const save = () => fs.writeFileSync(png, encode(pixels, meta.atlas.width, meta.atlas.height));
  pixels[pixels.findIndex((v, i) => i % 4 === 3 && v === 255) - 1] ^= 1;
  save();
  assert.ok(run(1, 'verify', folder).issues.some((i) => i.code === 'atlas_digest'));
  delete meta.integrity;
  write(manifest, meta);
  assert.ok(run(1, 'verify', folder, '--against', file).issues.some((i) => i.code === 'source_mismatch'));
  original.copy(pixels);
  pixels[3] = 255;
  save();
  assert.ok(run(1, 'verify', folder).issues.some((i) => i.code === 'atlas_mismatch'));
  original.copy(pixels);
  save();
  meta.actions[1].frames[1].gap = 9;
  write(manifest, meta);
  assert.ok(run(1, 'verify', folder).issues.some((i) => i.code === 'manifest_mismatch'));
  meta.actions[0].frames[0].rect.x = -1;
  write(manifest, meta);
  assert.ok(run(1, 'verify', folder).issues.some((i) => i.code === 'invalid_layout'));
  const legacy = run(0, 'verify', path.join(root, 'godot'));
  assert.equal(legacy.verification.integrity, 'unavailable');
});
test('semi-transparent colors and fully transparent RGB survive CLI export without clipping', () => {
  const data = Buffer.alloc(32 * 32 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([17, 23, 71, i % 128 === 0 ? 0 : 127], i);
  fs.writeFileSync(here('alpha.png'), encode(data, 32, 32));
  const draft = run(1, 'inspect', 'alpha.png', '--out', 'alpha.spriteproof.json');
  const p = read(draft.output);
  p.actions[0].frames[0].anchor = { x: -3, y: 41 };
  write(here('outside.json'), p);
  const dir = run(1, 'export', 'outside.json', '--out', 'alpha').output;
  assert.ok(run(1, 'verify', dir, '--against', 'outside.json').verification.ok);
  const meta = read(path.join(dir, 'spriteproof.json'));
  const f = meta.actions[0].frames[0];
  const rgba = decode(fs.readFileSync(path.join(dir, 'atlas.png')));
  for (let y = 0; y < 32; y++) {
    const from = (f.offset.x + (f.offset.y + y) * meta.atlas.width) * 4;
    assert.deepEqual(rgba.subarray(from, from + 128), data.subarray(y * 128, y * 128 + 128));
  }
});
test('Godot export is real, missing/wrong engine cannot pass, modified scripts are rejected', () => {
  const source = fixed('godot.spriteproof.json');
  const folder = run(0, 'export', source, '--engine', 'godot', '--out', 'godot').output;
  for (const f of ['project.godot', 'main.tscn', 'viewer.gd'])
    assert.deepEqual(fs.readFileSync(path.join(folder, f)), fs.readFileSync(path.join(root, 'godot', f)));
  assert.equal(
    run(2, 'verify', folder, '--engine', 'godot', '--godot', here('not-here')).error.code,
    'GODOT_MISSING'
  );
  assert.equal(
    run(2, 'verify', folder, '--engine', 'godot', '--godot', process.execPath).error.code,
    'GODOT_VERSION'
  );
  if (process.env.GODOT4) {
    const report = run(0, 'verify', folder, '--against', source, '--engine', 'godot');
    assert.ok(report.verification.engine.ok);
    assert.equal(report.verification.engine.rendered, false);
    assert.match(report.verification.engine.version, /^4\./);
  }
  fs.appendFileSync(path.join(folder, 'viewer.gd'), '\n# Edited template\n');
  assert.ok(run(1, 'verify', folder, '--engine', 'godot').issues.some((i) => i.code === 'viewer_mismatch'));
});
