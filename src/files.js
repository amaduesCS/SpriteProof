/* PNG and project I/O. Nothing is fetched from URLs in a project. */
window.Files = (() => {
  'use strict';
  const P = Proof,
    { LIMIT } = P;
  const fail = (code) => {
    throw new Error(code);
  };
  const bytes = (s) => new TextEncoder().encode(s);
  const png = (c) =>
    new Promise((resolve, reject) =>
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('image'))), 'image/png')
    );
  function frame(id, canvas) {
    const { width: w, height: h } = canvas;
    const info = P.analyze(canvas.getContext('2d').getImageData(0, 0, w, h).data, w, h);
    return { id, w, h, canvas, info, anchor: { x: 0, y: 0 }, state: 'review', manual: false };
  }
  function example() {
    const actions = ['Idle', 'Walk'].map((name, index) => ({
      name,
      source: { type: 'sequence' },
      frames: Array.from({ length: index ? 8 : 4 }, (_, i) => {
        const id = name.toLowerCase() + '_' + String(i + 1).padStart(2, '0') + '.png';
        const f = frame(id, FoxArt.fox(!!index, i));
        f.state = index && i === 3 ? 'air' : 'ground';
        f.anchor = { x: 48, y: index ? 86 : 98 };
        f.manual = f.state === 'air';
        return f;
      }),
    }));
    return P.validate({ format: 'SpriteProof/1', name: 'Ember', base: { x: 48, y: 98 }, fps: 8, actions });
  }

  async function header(blob) {
    const buf = await blob.slice(0, 33).arrayBuffer();
    const view = new DataView(buf);
    if (
      buf.byteLength < 33 ||
      view.getUint32(0) !== 0x89504e47 ||
      view.getUint32(4) !== 0x0d0a1a0a ||
      view.getUint32(8) !== 13 ||
      view.getUint32(12) !== 0x49484452
    )
      fail('image');
    const width = view.getUint32(16),
      height = view.getUint32(20);
    P.dimensions(width, height, LIMIT.side);
    return { width, height };
  }
  async function decode(blob, w, h) {
    // Passing a PNG blob instead of an external URL also works under file://.
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode().catch(() => fail('image'));
      if (image.naturalWidth !== w || image.naturalHeight !== h) fail('image');
      return image;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function cut(image, { id, w, h, sx = 0, sy = 0 }) {
    const c = FoxArt.canvas(w, h);
    c.getContext('2d').drawImage(image, sx, sy, w, h, 0, 0, w, h);
    return frame(id, c);
  }
  async function readAction(files, name, sheet) {
    if (!files.length || files.length > LIMIT.count || files.reduce((n, f) => n + f.size, 0) > LIMIT.bytes)
      fail('size');
    const a = { name, frames: [], source: { type: 'sequence' } };
    if (sheet) {
      if (files.length !== 1) fail('one');
      const file = files[0];
      const { width, height } = await header(file);
      const cells = P.grid(file.name, width, height, sheet.cols, sheet.rows);
      const image = await decode(file, width, height);
      a.source = { type: 'grid', name: file.name, width, height, ...sheet };
      a.frames = cells.map((cell) => cut(image, cell));
    } else {
      let total = 0;
      for (const file of files) {
        const { width: w, height: h } = await header(file);
        P.dimensions(w, h);
        if ((total += w * h) > LIMIT.pixels) fail('size');
        a.frames.push(cut(await decode(file, w, h), { id: file.name, w, h }));
      }
    }
    P.validateAction(a);
    return a;
  }
  function serialize(p) {
    P.validate(p);
    const data = JSON.stringify(p, (key, value) => {
      if (key === 'info') return undefined;
      if (key === 'canvas') return value.toDataURL('image/png');
      return value;
    });
    const blob = new Blob([data], { type: 'application/json' });
    if (blob.size > LIMIT.bytes) fail('size');
    return blob;
  }
  async function open(file) {
    if (file.size > LIMIT.bytes) fail('size');
    let p;
    try {
      p = P.validate(JSON.parse(await file.text()));
    } catch {
      fail('format');
    }
    for (const f of P.frames(p)) {
      const prefix = 'data:image/png;base64,';
      if (typeof f.canvas !== 'string' || !f.canvas.startsWith(prefix)) fail('format');
      const bin = atob(f.canvas.slice(prefix.length));
      const data = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
      const blob = new Blob([data], { type: 'image/png' });
      const { width, height } = await header(blob);
      if (f.w !== width || f.h !== height) fail('resize');
      const image = await decode(blob, f.w, f.h);
      const copy = cut(image, { id: f.id, w: f.w, h: f.h });
      f.canvas = copy.canvas;
      f.info = copy.info;
    }
    return p;
  }
  function render(p) {
    const meta = P.plan(p),
      c = FoxArt.canvas(meta.atlas.width, meta.atlas.height);
    const ctx = c.getContext('2d');
    meta.actions.forEach((a, i) =>
      a.frames.forEach((f, j) => {
        ctx.drawImage(p.actions[i].frames[j].canvas, f.rect.x + f.offset.x, f.rect.y + f.offset.y);
      })
    );
    return { meta, canvas: c };
  }

  // Tiny ZIP32 STORE writer. Only fixed, trusted filenames are used.
  const table = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let j = 0; j < 8; j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
    return i;
  });
  function zip(entries) {
    const local = [],
      central = [];
    let start = 0,
      size = 0;
    for (const [path, value] of Object.entries(entries)) {
      const name = bytes(path),
        data = typeof value === 'string' ? bytes(value) : value;
      let crc = -1;
      for (const b of data) crc = (crc >>> 8) ^ table[(crc ^ b) & 255];
      function record(index) {
        const buf = new ArrayBuffer(index ? 46 : 30),
          v = new DataView(buf);
        const word = (i, n) => v.setUint16(i, n, true),
          dword = (i, n) => v.setUint32(i, n, true);
        dword(0, index ? 0x02014b50 : 0x04034b50);
        word(4, 20);
        const d = index ? 2 : 0;
        word(4 + d, 20);
        word(6 + d, 0x800);
        word(12 + d, 33);
        dword(14 + d, ~crc);
        dword(18 + d, data.length);
        dword(22 + d, data.length);
        word(26 + d, name.length);
        if (index) dword(42, start);
        return buf;
      }
      local.push(record(false), name, data);
      central.push(record(true), name);
      start += 30 + name.length + data.length;
      size += 46 + name.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    for (const i of [8, 10]) end.setUint16(i, central.length / 2, true);
    end.setUint32(12, size, true);
    end.setUint32(16, start, true);
    return new Blob([...local, ...central, end], { type: 'application/zip' });
  }
  async function bundle(p, kind) {
    const { meta, canvas } = render(p);
    if (kind === 'png') return [await png(canvas), 'atlas.png'];
    const json = JSON.stringify(meta, null, 2);
    if (kind === 'json') return [new Blob([json], { type: 'application/json' }), 'spriteproof.json'];
    const entries = {
      'atlas.png': new Uint8Array(await (await png(canvas)).arrayBuffer()),
      'spriteproof.json': json,
    };
    if (kind === 'godot') Object.assign(entries, window.GodotFiles);
    return [zip(entries), 'SpriteProof-' + (kind === 'godot' ? 'Godot' : 'Atlas') + '.zip'];
  }
  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return { frame, example, readAction, serialize, open, render, bundle, download, header };
})();
