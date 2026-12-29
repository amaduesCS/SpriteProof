'use strict';
const fs = require('node:fs');
const path = require('node:path');
const P = require('../src/core.js');
const PNG = require('../vendor/pngjs/png-sync.js');
const CRC = require('../vendor/pngjs/crc.js');

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}
function check(value, code, message) {
  if (!value) fail(code, message);
}

function read(file, limit = P.LIMIT.bytes) {
  const stats = fs.statSync(file);
  check(stats.isFile(), 'FILE', 'Expected a regular file: ' + file);
  check(stats.size <= limit, 'SIZE', 'Input exceeds size limit: ' + file);
  return fs.readFileSync(file);
}
function json(file) {
  const buf = read(file);
  try {
    return JSON.parse(buf.toString('utf8').replace(/^\uFEFF/, ''));
  } catch {
    fail('JSON', 'Invalid JSON: ' + file);
  }
}
function writeNew(file, contents) {
  const dst = path.resolve(file);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  // Open exclusively even for dangling symlinks. Never truncate an existing file.
  const fd = fs.openSync(dst, 'wx', 0o644);
  try {
    fs.writeFileSync(fd, contents);
  } catch (e) {
    fs.unlinkSync(dst);
    throw e;
  } finally {
    fs.closeSync(fd);
  }
  return dst;
}
function outputFolder(dir, entries) {
  const dst = path.resolve(dir);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.mkdirSync(dst);
  const written = [];
  try {
    for (const [key, data] of Object.entries(entries)) written.push(writeNew(path.join(dst, key), data));
  } catch (e) {
    for (const f of written) fs.unlinkSync(f);
    try {
      fs.rmdirSync(dst);
    } catch {}
    throw e;
  }
  return dst;
}

// Check the complete chunk envelope before passing dimensions to a decoder.
// Reject APNG instead of silently reading just its first image.
function header(buf, atlas = false) {
  const bad = () => fail('PNG', 'Expected an intact static PNG.');
  if (
    buf.length < 45 ||
    buf.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
    buf.readUInt32BE(8) !== 13 ||
    buf.toString('latin1', 12, 16) !== 'IHDR'
  )
    bad();
  const w = buf.readUInt32BE(16),
    h = buf.readUInt32BE(20);
  check(
    w && h && w <= P.LIMIT.side && h <= P.LIMIT.side && w * h <= (atlas ? P.LIMIT.atlas : P.LIMIT.pixels),
    'SIZE',
    'PNG dimensions exceed the limit.'
  );
  const depths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
  if (!depths[buf[25]]?.includes(buf[24]) || buf[26] || buf[27] || buf[28] > 1) bad();
  for (let i = 8; i + 12 <= buf.length; ) {
    const size = buf.readUInt32BE(i),
      end = i + 8 + size;
    const type = buf.toString('latin1', i + 4, i + 8);
    if (end + 4 > buf.length || CRC.crc32(buf.subarray(i + 4, end)) !== buf.readInt32BE(end)) bad();
    if ((type === 'IHDR' && i !== 8) || type === 'acTL') bad();
    if (type === 'IEND') {
      if (size || end + 4 !== buf.length) bad();
      return { w, h };
    }
    i = end + 4;
  }
  bad();
}
function decode(buf) {
  try {
    return PNG.read(buf).data;
  } catch (e) {
    fail('PNG', 'Invalid PNG data: ' + e.message);
  }
}
function encode(data, width, height) {
  return PNG.write({ width, height, data }, { deflateLevel: 6 });
}
function blit(from, stride, sx, sy, to, destStride, dx, dy, w, h) {
  for (let row = 0; row < h; row++) {
    const start = ((sy + row) * stride + sx) * 4;
    from.copy(to, ((dy + row) * destStride + dx) * 4, start, start + w * 4);
  }
}
function crop(data, stride, x, y, w, h) {
  const result = Buffer.alloc(w * h * 4);
  blit(data, stride, x, y, result, w, 0, 0, w, h);
  return result;
}
function frame(id, w, h, data) {
  return {
    id,
    w,
    h,
    data,
    info: P.analyze(data, w, h),
    state: 'review',
    manual: false,
    anchor: { x: 0, y: 0 },
  };
}
module.exports = {
  check,
  fail,
  read,
  json,
  writeNew,
  outputFolder,
  header,
  decode,
  encode,
  blit,
  crop,
  frame,
};
