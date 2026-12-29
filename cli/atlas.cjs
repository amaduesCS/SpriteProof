'use strict';
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const P = require('../src/core.js');
const { check, fail, header, decode, encode, blit, crop, read, json, outputFolder } = require('./io.cjs');
const { inspect, response } = require('./report.cjs');
const root = path.resolve(__dirname, '..');
const hash = (x) => createHash('sha256').update(x).digest('hex');
function viewer() {
  const files = {};
  for (const name of ['project.godot', 'main.tscn', 'viewer.gd'])
    files[name] = read(path.join(root, 'godot', name));
  files['VIEWER-LICENSE.txt'] =
    'Applies to the SpriteProof viewer code only. Your sprite assets retain their own terms.\n\n' +
    read(path.join(root, 'LICENSE'));
  return files;
}
function render(p, meta) {
  const { width, height } = meta.atlas;
  const rgba = Buffer.alloc(width * height * 4);
  p.actions.forEach((a, i) =>
    a.frames.forEach((f, j) => {
      const { rect, offset } = meta.actions[i].frames[j];
      blit(f.data, f.w, 0, 0, rgba, width, rect.x + offset.x, rect.y + offset.y, f.w, f.h);
    })
  );
  return rgba;
}
function publish(p, dir, engine) {
  const meta = P.plan(p);
  const png = encode(render(p, meta), meta.atlas.width, meta.atlas.height);
  meta.integrity = { atlasSHA256: hash(png), manifestSHA256: hash(JSON.stringify(meta)) };
  return outputFolder(dir, {
    'atlas.png': png,
    'spriteproof.json': JSON.stringify(meta, null, 2) + '\n',
    ...(engine === 'godot' ? viewer() : {}),
  });
}

function godotExecutable(explicit) {
  const selected = explicit || process.env.GODOT4;
  for (const name of selected ? [selected] : ['godot4', 'godot']) {
    const executable = name.includes('/') || name.includes(path.sep) ? path.resolve(name) : name;
    const v = spawnSync(executable, ['--version'], { encoding: 'utf8', timeout: 12000 });
    if (v.error?.code === 'ENOENT') continue;
    if (v.status === 0 && /^4\./.test(v.stdout.trim())) return { executable, version: v.stdout.trim() };
    if (selected) fail('GODOT_VERSION', 'Expected a working Godot 4 executable. Check --godot or GODOT4.');
  }
  fail(
    'GODOT_MISSING',
    'Godot 4 not found. Provide --godot /path/to/godot or set GODOT4. Headless check did not run.'
  );
}
function runEngine(png, manifest, override, count) {
  const { executable, version } = godotExecutable(override);
  // Never start a supplied project or an untrusted script during verification.
  // Load only the validated data into an isolated copy of our reference viewer.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spriteproof-check-'));
  try {
    const files = { ...viewer(), 'atlas.png': png, 'spriteproof.json': JSON.stringify(manifest) };
    for (const [name, data] of Object.entries(files))
      fs.writeFileSync(path.join(dir, name), data, { flag: 'wx' });
    const result = spawnSync(
      executable,
      ['--headless', '--path', dir, '--quit-after', '60', '--', '--check'],
      {
        cwd: dir,
        encoding: 'utf8',
        timeout: 45000,
        maxBuffer: 1024 * 1024,
      }
    );
    if (result.error) fail('GODOT_EXEC', result.error.message);
    const marker = result.stdout.match(/^SPRITEPROOF ATLAS OK\s+frames=(\d+)\s+actions=(\d+)/m);
    const ok =
      result.status === 0 && !!marker && +marker[1] === count && +marker[2] === manifest.actions.length;
    return {
      ok,
      version,
      headless: true,
      rendered: false,
      exitCode: result.status,
      message: ok ? marker[0] : (result.stderr || result.stdout || 'No verifier result').slice(-1200),
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function unpack(meta, rgba, w, h) {
  check(
    meta?.format === 'SpriteProofAtlas/1' &&
      meta.image === 'atlas.png' &&
      Array.isArray(meta.actions) &&
      meta.actions.length <= P.LIMIT.count,
    'MANIFEST',
    'Expected SpriteProofAtlas/1 with atlas.png.'
  );
  const p = {
    format: 'SpriteProof/1',
    name: meta.name,
    base: meta.base,
    fps: meta.fps,
    actions: meta.actions.map((a) => {
      check(Array.isArray(a?.frames) && a.frames.length <= P.LIMIT.count, 'MANIFEST', 'Invalid frame list.');
      return {
        name: a.name,
        source: a.source,
        frames: a.frames.map((f) => ({
          id: f?.id,
          w: f?.size?.w,
          h: f?.size?.h,
          state: f?.contact,
          anchor: f?.anchor,
          manual: f?.manual,
        })),
      };
    }),
  };
  P.validate(p);
  p.actions.forEach((a, i) =>
    a.frames.forEach((f, j) => {
      const { rect: r, offset: d } = meta.actions[i].frames[j];
      check(
        [r?.x, r?.y, r?.w, r?.h, d?.x, d?.y].every((n) => Number.isSafeInteger(n) && n >= 0) &&
          r.x + r.w <= w &&
          r.y + r.h <= h &&
          d.x + f.w <= r.w &&
          d.y + f.h <= r.h,
        'RECT',
        'Out-of-range source or cell: ' + f.id
      );
      const data = crop(rgba, w, r.x + d.x, r.y + d.y, f.w, f.h);
      f.data = data;
      f.info = P.analyze(data, f.w, f.h);
    })
  );
  return p;
}
function verify(input, opt, against) {
  const src = path.resolve(input);
  const dir = fs.statSync(src).isDirectory() ? src : path.dirname(src);
  check(
    src === dir || ['spriteproof.json', 'project.godot'].includes(path.basename(src)),
    'INPUT',
    'Use an exported directory, spriteproof.json or project.godot.'
  );
  const doc = json(path.join(dir, 'spriteproof.json'));
  check(doc?.format === 'SpriteProofAtlas/1', 'MANIFEST', 'Expected exported SpriteProofAtlas/1 data.');
  const { integrity, ...meta } = doc;
  const buf = read(path.join(dir, 'atlas.png'));
  const { w, h } = header(buf, true),
    rgba = decode(buf);
  const v = {
    mode: opt.engine === 'godot' ? 'godot-headless' : 'atlas',
    ok: false,
    integrity: integrity ? 'checked' : 'unavailable',
    against: !!against,
  };
  const issues = [];
  function issue(code, message) {
    issues.push({ code, message, severity: 'error', canAutoFix: false });
  }
  if (integrity) {
    if (integrity.atlasSHA256 !== hash(buf)) issue('atlas_digest', 'PNG bytes changed after export.');
    if (integrity.manifestSHA256 !== hash(JSON.stringify(meta)))
      issue('manifest_digest', 'Manifest changed after export.');
  }
  if (meta.atlas?.width !== w || meta.atlas?.height !== h)
    issue('atlas_size', 'PNG dimensions differ from the manifest.');
  if (opt.engine === 'godot') {
    const files = viewer();
    const scripts = ['project.godot', 'main.tscn', 'viewer.gd'];
    const provided = scripts.some((name) => fs.existsSync(path.join(dir, name)));
    v.viewer = provided ? 'matched-template' : 'bundled-reference';
    if (provided)
      for (const name of scripts) {
        const file = path.join(dir, name);
        if (!fs.existsSync(file) || !read(file).equals(files[name])) {
          v.viewer = 'mismatch';
          issue('viewer_mismatch', 'Missing or modified viewer component: ' + name);
        }
      }
  }
  let p;
  try {
    p = unpack(meta, rgba, w, h);
    const canonical = P.plan(p);
    if (!equal(canonical, meta))
      issue('manifest_mismatch', 'Recomputed grid, anchors, bounds, contacts, gaps or issue flags differ.');
    if (!render(p, canonical).equals(rgba))
      issue('atlas_mismatch', 'Unexpected pixels, shifts or nonempty padding.');
    if (against) {
      const expected = P.plan(against);
      if (!equal(expected, meta) || !render(against, expected).equals(rgba))
        issue('source_mismatch', 'Export differs from the supplied source project or its RGBA pixels.');
    }
  } catch (e) {
    issue('invalid_layout', e.message);
  }
  if (opt.engine === 'godot' && !issues.length) {
    v.engine = runEngine(buf, doc, opt.godot, P.frames(p).length);
    if (!v.engine.ok) issue('godot_check', v.engine.message);
  }
  v.ok = issues.length === 0;
  if (!v.ok)
    return response('verify', 'fail', {
      summary: { errors: issues.length, warnings: 0, findings: issues.length },
      verification: v,
      issues,
    });
  return inspect(p, 'verify', { verification: v });
}
module.exports = { publish, verify };
