'use strict';
const fs = require('node:fs');
const path = require('node:path');
const P = require('../src/core.js');
const { check, read, json, writeNew, header, decode, encode, crop, frame } = require('./io.cjs');
const demo = path.resolve(__dirname, '../examples/ember.json');
const prefix = 'data:image/png;base64,';
const cmp = new Intl.Collator('en', { numeric: true, caseFirst: 'upper' });
const natural = (a, b) => cmp.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
const pngName = (s) => /\.png$/i.test(s);
const inside = (root, file) => {
  const rel = path.relative(root, file);
  return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
};
const record = (x) => x && typeof x === 'object' && !Array.isArray(x);

function keys(obj, allowed) {
  check(
    record(obj) && Object.keys(obj).every((k) => allowed.includes(k)),
    'CONFIG',
    'Invalid configuration. Allowed fields: ' + allowed.join(', ')
  );
}
function point(value) {
  keys(value, ['x', 'y']);
  check(
    [value.x, value.y].every((n) => Number.isInteger(n) && Math.abs(n) <= P.LIMIT.anchor),
    'ANCHOR',
    'Expected integer anchor coordinates in ±4096.'
  );
  return { x: value.x, y: value.y };
}
function gridSpec(value) {
  const parts = typeof value === 'string' && /^(\d+)[xX](\d+)$/.exec(value);
  check(parts && Number(parts[1]) && Number(parts[2]), 'GRID', 'Use COLSxROWS, for example 4x2.');
  return { cols: Number(parts[1]), rows: Number(parts[2]) };
}
function guardFrames() {
  let pixels = 0,
    count = 0,
    bytes = 0;
  return (w, h, size, n = 1) => {
    pixels += w * h;
    count += n;
    bytes += size;
    check(
      count <= P.LIMIT.count && pixels <= P.LIMIT.pixels && bytes <= P.LIMIT.bytes,
      'SIZE',
      'Source set exceeds 240 frames, 12 MP or 80 MiB.'
    );
  };
}
function names(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).filter((item) => !item.name.startsWith('.'));
}
function pngFiles(dir) {
  return names(dir)
    .filter((item) => item.isFile() && pngName(item.name))
    .map((item) => item.name)
    .sort(natural);
}
function rawAction(file, name, grid, budget) {
  const directory = fs.statSync(file).isDirectory();
  const paths = directory ? pngFiles(file).map((id) => path.join(file, id)) : [file];
  check(paths.length && paths.length <= P.LIMIT.count, 'COUNT', 'Expected 1–240 PNGs in ' + file);
  check(!grid || paths.length === 1, 'GRID', 'Grid mode requires exactly one PNG.');
  const a = { name, source: { type: 'sequence' }, frames: [] };
  for (const full of paths) {
    check(pngName(full), 'INPUT', 'Expected a PNG file: ' + full);
    const buf = read(full),
      id = path.basename(full),
      { w, h } = header(buf);
    if (grid) {
      const { cols, rows } = gridSpec(grid);
      const cells = P.grid(id, w, h, cols, rows);
      budget(w, h, buf.length, cells.length);
      const rgba = decode(buf);
      a.source = { type: 'grid', name: id, width: w, height: h, cols, rows };
      a.frames = cells.map((c) => frame(c.id, c.w, c.h, crop(rgba, w, c.sx, c.sy, c.w, c.h)));
    } else {
      P.dimensions(w, h);
      budget(w, h, buf.length);
      a.frames.push(frame(id, w, h, decode(buf)));
    }
  }
  P.validateAction(a);
  return a;
}
function rawEntries(root, grid) {
  if (!fs.statSync(root).isDirectory()) return [{ name: 'Default', path: '.', grid }];
  const folders = names(root)
    .filter((d) => d.isDirectory() && pngFiles(path.join(root, d.name)).length)
    .map((d) => d.name)
    .sort(natural);
  if (!folders.length) return [{ name: 'Default', path: '.', grid }];
  check(
    !pngFiles(root).length && !grid,
    'MIXED',
    'Mixed PNGs and action folders need an explicit config. For the sample use @demo.'
  );
  return folders.map((name) => ({ name, path: name }));
}
function materialize(root, config) {
  keys(config, ['format', 'name', 'fps', 'base', 'actions']);
  check(
    config.format === 'SpriteProofConfig/1' &&
      Array.isArray(config.actions) &&
      config.actions.length &&
      config.actions.length <= P.LIMIT.count,
    'CONFIG',
    'Expected SpriteProofConfig/1 with one or more actions.'
  );
  const real = fs.realpathSync(root),
    budget = guardFrames();
  const actions = config.actions.map((spec) => {
    keys(spec, ['path', 'name', 'grid', 'frames']);
    check(
      typeof spec.path === 'string' && spec.path && !path.isAbsolute(spec.path),
      'CONFIG',
      'Use an action path relative to the sprite root.'
    );
    const file = fs.realpathSync(path.resolve(real, spec.path));
    check(inside(real, file), 'CONFIG', 'Action paths must stay inside the sprite root.');
    check(
      spec.grid === undefined || (typeof spec.grid === 'string' && spec.grid),
      'GRID',
      'Use a grid such as 4x2.'
    );
    const a = rawAction(file, spec.name, spec.grid, budget);
    if (spec.frames !== undefined) {
      check(
        Array.isArray(spec.frames) && spec.frames.length === a.frames.length,
        'CONFIG',
        'Frame annotations must list every ID once in order for ' + spec.name
      );
      spec.frames.forEach((tag, i) => {
        keys(tag, ['id', 'state', 'anchor']);
        const f = a.frames[i];
        check(
          tag.id === f.id,
          'IDENTITY',
          'Expected ' + spec.name + '/' + f.id + ' at index ' + i + '. Check names and natural order.'
        );
        if (tag.state !== undefined) f.state = tag.state;
        if (tag.anchor !== undefined) {
          f.anchor = point(tag.anchor);
          f.manual = true;
        }
      });
    }
    return a;
  });
  const all = actions.flatMap((a) => a.frames);
  const first = all.find((f) => f.info.bounds) || all[0];
  const base =
    config.base === undefined
      ? { x: Math.floor(first.w / 2), y: first.info.bounds?.bottom ?? first.h }
      : point(config.base);
  for (const f of all) if (!f.manual) f.anchor = { ...base };
  return P.validate({
    format: 'SpriteProof/1',
    name: config.name ?? 'Sprites',
    fps: config.fps ?? 8,
    base,
    actions,
  });
}
function saved(obj) {
  const p = P.validate(obj);
  for (const f of P.frames(p)) {
    check(
      typeof f.canvas === 'string' && f.canvas.startsWith(prefix),
      'FORMAT',
      'Expected embedded PNGs in a web project.'
    );
    const text = f.canvas.slice(prefix.length),
      buf = Buffer.from(text, 'base64');
    check(buf.toString('base64') === text, 'FORMAT', 'Invalid embedded PNG encoding.');
    const { w, h } = header(buf);
    check(w === f.w && h === f.h, 'RESIZE', 'Embedded frame dimensions do not match ' + f.id);
    f.data = decode(buf);
    f.info = P.analyze(f.data, w, h);
    delete f.canvas;
  }
  return p;
}
function load(input, options = {}) {
  const src = input === '@demo' ? demo : path.resolve(input);
  if (options.config !== undefined) {
    check(
      !options.grid && fs.statSync(src).isDirectory(),
      'CONFIG',
      '--config takes a sprite directory and defines its own grids.'
    );
    return materialize(src, json(options.config));
  }
  if (/\.json$/i.test(src) && !fs.statSync(src).isDirectory()) {
    check(!options.grid, 'GRID', 'Grids must be specified inside the configuration for JSON input.');
    const obj = json(src);
    if (obj?.format === 'SpriteProofConfig/1') return materialize(path.dirname(src), obj);
    check(
      obj?.format === 'SpriteProof/1',
      'FORMAT',
      'Expected a SpriteProof project or config. For exported atlas metadata use verify.'
    );
    return saved(obj);
  }
  if (options.grid !== undefined) gridSpec(options.grid);
  return materialize(src, {
    format: 'SpriteProofConfig/1',
    name: 'Sprites',
    actions: rawEntries(src, options.grid),
  });
}
function save(p, file) {
  check(/\.spriteproof\.json$/i.test(file), 'OUTPUT', 'Use a new *.spriteproof.json project path.');
  const copy = {
    ...P.validate(p),
    actions: p.actions.map((a) => ({
      ...a,
      frames: a.frames.map((f) => ({
        id: f.id,
        w: f.w,
        h: f.h,
        state: f.state,
        anchor: f.anchor,
        manual: f.manual,
        canvas: prefix + encode(f.data, f.w, f.h).toString('base64'),
      })),
    })),
  };
  const text = JSON.stringify(copy) + '\n';
  check(Buffer.byteLength(text) <= P.LIMIT.bytes, 'SIZE', 'Project exceeds the 80 MiB web limit.');
  return writeNew(file, text);
}
function replacement(p, actionName, input) {
  const old = p.actions.find((a) => a.name === actionName);
  check(old, 'ACTION', 'Choose an existing action with --action.');
  const grid = old.source.type === 'grid' ? old.source.cols + 'x' + old.source.rows : undefined;
  const incoming = rawAction(path.resolve(input), actionName, grid, guardFrames());
  const next = P.replace(old, incoming);
  return P.validate({ ...p, actions: p.actions.map((a) => (a === old ? next : a)) });
}
module.exports = { load, save, replacement };
