/* Pure project rules, shared by the offline editor and the Node tests. */
(function (root) {
  'use strict';
  const LIMIT = {
    count: 240,
    frame: 2048,
    side: 8192,
    pixels: 12_000_000,
    atlas: 16_777_216,
    anchor: 4096,
    bytes: 80 * 1024 * 1024,
  };
  const states = ['ground', 'air', 'review'];
  const fail = (code) => {
    throw new Error(code);
  };
  const integer = (n, lo, hi) => Number.isInteger(n) && lo <= n && n <= hi;
  const validName = (s) =>
    typeof s === 'string' &&
    s.trim() === s &&
    s.length > 0 &&
    s.length <= 180 &&
    !/[\x00-\x1F\x7F/\\]/.test(s);
  const nameKey = (s) => s.normalize('NFC').toLowerCase();
  const anchorOK = (a) => a && ['x', 'y'].every((k) => integer(a[k], -LIMIT.anchor, LIMIT.anchor));
  function dimensions(w, h, side = LIMIT.frame) {
    if (!integer(w, 1, side) || !integer(h, 1, side) || w * h > LIMIT.pixels) fail('size');
  }
  function grid(name, width, height, cols, rows) {
    dimensions(width, height, LIMIT.side);
    if (
      !integer(cols, 1, LIMIT.count) ||
      !integer(rows, 1, LIMIT.count) ||
      cols * rows > LIMIT.count ||
      width % cols ||
      height % rows
    )
      fail('grid');
    const w = width / cols,
      h = height / rows;
    dimensions(w, h);
    return Array.from({ length: cols * rows }, (_, i) => {
      const col = i % cols,
        row = Math.floor(i / cols);
      return { id: name + '#' + (row + 1) + ',' + (col + 1), w, h, sx: col * w, sy: row * h };
    });
  }

  // Require support from the bottom into the silhouette. Row counts alone
  // cannot distinguish a nearby speck from a foot or a flat translucent shadow.
  function supported(rgba, w, bounds, peak) {
    const { left, right, top, bottom } = bounds;
    // Scale the support test to the image. Faded sprites can still have a
    // strong contact relative to the rest of the body.
    const depth = Math.min(bottom - top, 36, Math.max(6, Math.ceil((bottom - top) / 3)));
    const threshold = Math.max(96, Math.ceil(peak * 0.85));
    let path = new Uint8Array(w + 2),
      next = new Uint8Array(w + 2);
    let dense = false;
    for (let dy = 0; dy < depth; dy++) {
      let seen = false;
      const row = (bottom - 1 - dy) * w;
      for (let x = left; x < right; x++) {
        const alpha = rgba[(row + x) * 4 + 3];
        const linked = dy === 0 || path[x] || path[x + 1] || path[x + 2];
        next[x + 1] = alpha >= 96 && linked ? 1 : 0;
        if (!next[x + 1]) continue;
        if (dy < 2 && alpha >= threshold) dense = true;
        seen = true;
      }
      if (!seen) return false;
      [path, next] = [next, path];
    }
    return dense;
  }

  // Half-open bounds in source pixels. y=bottom is the edge below the last row.
  function analyze(rgba, w, h) {
    dimensions(w, h);
    if (rgba.length !== w * h * 4) fail('image');
    let left = w,
      top = h,
      right = 0,
      bottom = 0,
      count = 0,
      peak = 0,
      hash = 2166136261;
    const rows = new Uint32Array(h);
    for (let i = 0; i < rgba.length; i += 4) {
      for (let c = 0; c < 4; c++) hash = Math.imul(hash ^ rgba[i + c], 16777619);
      const alpha = rgba[i + 3];
      if (!alpha) continue;
      const x = (i / 4) % w,
        y = Math.floor(i / 4 / w);
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = y + 1;
      count++;
      if (alpha > peak) peak = alpha;
      if (alpha >= 96) rows[y]++;
    }
    const fingerprint = (hash >>> 0).toString(16).padStart(8, '0');
    if (!count) return { bounds: null, edges: [], uncertain: true, fingerprint };
    const bounds = { left, top, right, bottom };
    const edges = ['left', 'top', 'right', 'bottom'].filter(
      (_, i) => [left, top, w - right, h - bottom][i] <= 1
    );
    // Isolated dust, weak/shadow-like contact, multiple floating islands and
    // possible source clipping need human inspection. Never infer contact.
    let separated = false;
    for (let y = top + 1; y < bottom - 1; y++) if (!rows[y]) separated = true;
    const sole = rows[bottom - 1];
    const uncertain =
      !!edges.length ||
      sole < 2 ||
      sole > (right - left) * 0.85 ||
      separated ||
      !rows[bottom - 2] ||
      count < 12 ||
      !supported(rgba, w, bounds, peak);
    return { bounds, edges, uncertain, fingerprint };
  }
  function frames(p) {
    return p.actions.flatMap((a) => a.frames);
  }
  function validateAction(a) {
    if (
      !a ||
      !validName(a.name) ||
      !Array.isArray(a.frames) ||
      !a.frames.length ||
      a.frames.length > LIMIT.count ||
      !a.source
    )
      fail('format');
    const s = a.source;
    let cells;
    if (s.type === 'grid') {
      if (!validName(s.name)) fail('format');
      cells = grid(s.name, s.width, s.height, s.cols, s.rows);
      if (cells.length !== a.frames.length) fail('count');
    } else if (s.type !== 'sequence') fail('format');
    const ids = new Set();
    a.frames.forEach((f, i) => {
      if (
        !f ||
        !validName(f.id) ||
        !anchorOK(f.anchor) ||
        !states.includes(f.state) ||
        typeof f.manual !== 'boolean'
      )
        fail('format');
      dimensions(f.w, f.h);
      if (cells && ['id', 'w', 'h'].some((k) => cells[i][k] !== f[k])) fail('layout');
      if (ids.has(nameKey(f.id))) fail('duplicate');
      ids.add(nameKey(f.id));
    });
  }
  function validate(p) {
    if (
      !p ||
      p.format !== 'SpriteProof/1' ||
      !validName(p.name) ||
      !anchorOK(p.base) ||
      !integer(p.fps, 1, 30) ||
      !Array.isArray(p.actions) ||
      !p.actions.length ||
      p.actions.length > LIMIT.count
    )
      fail('format');
    const names = new Set();
    for (const a of p.actions) {
      validateAction(a);
      if (names.has(nameKey(a.name))) fail('duplicate');
      names.add(nameKey(a.name));
    }
    const list = frames(p);
    if (list.length > LIMIT.count || list.reduce((n, f) => n + f.w * f.h, 0) > LIMIT.pixels) fail('size');
    return p;
  }
  function project(name, action) {
    const first = action.frames.find((f) => f.info.bounds);
    if (!first) fail('emptySet');
    const base = { x: Math.floor(first.w / 2), y: first.info.bounds.bottom };
    return validate({ format: 'SpriteProof/1', name, fps: 8, base, actions: [initial(action, base)] });
  }
  function initial(action, base) {
    return {
      ...action,
      frames: action.frames.map((f) => ({ ...f, anchor: { ...base }, state: 'review', manual: false })),
    };
  }
  // Identities are scoped to an action. Never match by index alone. Reordering
  // old pixels under unchanged names is evidence of a swap, not a new mapping.
  function replace(a, b) {
    validateAction(a);
    validateAction(b);
    if (a.name !== b.name) fail('identity');
    if (a.frames.length !== b.frames.length) fail('count');
    if (['type', 'width', 'height', 'name', 'rows', 'cols'].some((k) => a.source[k] !== b.source[k]))
      fail('layout');
    const known = new Set(a.frames.map((f) => f.info.fingerprint));
    return {
      ...b,
      frames: b.frames.map((f, i) => {
        const old = a.frames[i];
        if (old.id !== f.id) fail(a.frames.some((o) => o.id === f.id) ? 'order' : 'identity');
        if (old.w !== f.w || old.h !== f.h) fail('resize');
        if (!!old.info.bounds !== !!f.info.bounds) fail('blankChange');
        if (old.info.fingerprint !== f.info.fingerprint && known.has(f.info.fingerprint)) fail('swap');
        return { ...f, anchor: { ...old.anchor }, state: old.state, manual: old.manual };
      }),
    };
  }
  // A positive gap means the visible sprite floats above the world origin.
  const gap = (f, pivot = f.anchor) => (f.info.bounds ? pivot.y - f.info.bounds.bottom : null);
  const canSnap = (f) => f.state === 'ground' && f.info.bounds && !f.info.uncertain;
  const candidate = (f) => !!canSnap(f) && !f.manual && gap(f) !== 0;
  const snap = (f) =>
    canSnap(f) ? { ...f, anchor: { ...f.anchor, y: f.info.bounds.bottom }, manual: false } : f;
  function issues(f) {
    if (!f.info.bounds) return ['empty'];
    const result = [];
    if (f.info.edges.length) result.push('edge');
    else if (f.info.uncertain) result.push('weak');
    if (f.state === 'review') result.push('review');
    if (f.state === 'ground' && gap(f) !== 0) result.push('offset');
    return result;
  }

  function plan(p) {
    validate(p);
    const list = frames(p);
    // Preserve the full source rectangles, even transparent margins and pivots
    // outside a frame. A shared integer pivot prevents half-pixel jitter.
    const extent = (fn) => Math.max(0, ...list.map(fn)) + 2;
    const pivot = { x: extent((f) => f.anchor.x), y: extent((f) => f.anchor.y) };
    const w = pivot.x + extent((f) => f.w - f.anchor.x),
      h = pivot.y + extent((f) => f.h - f.anchor.y);
    const choices = [];
    for (let cols = 1; cols <= list.length; cols++) {
      const width = w * cols,
        height = h * Math.ceil(list.length / cols);
      if (Math.max(width, height) <= LIMIT.side && width * height <= LIMIT.atlas)
        choices.push({ width, height, cols });
    }
    if (!choices.length) fail('atlasSize');
    const score = (o) => o.width * o.height + 0.2 * Math.max(o.width, o.height) ** 2;
    const atlas = choices.sort((a, b) => score(a) - score(b))[0];
    let i = 0;
    const actions = p.actions.map((a) => ({
      name: a.name,
      source: a.source,
      frames: a.frames.map((f) => {
        const x = (i % atlas.cols) * w,
          y = Math.floor(i / atlas.cols) * h;
        i++;
        return {
          id: f.id,
          rect: { x, y, w, h },
          size: { w: f.w, h: f.h },
          anchor: f.anchor,
          offset: { x: pivot.x - f.anchor.x, y: pivot.y - f.anchor.y },
          contact: f.state,
          manual: f.manual,
          bounds: f.info.bounds,
          beforeGap: gap(f, p.base),
          gap: gap(f),
          issues: issues(f),
        };
      }),
    }));
    return {
      format: 'SpriteProofAtlas/1',
      image: 'atlas.png',
      name: p.name,
      fps: p.fps,
      base: p.base,
      pivot,
      atlas,
      actions,
    };
  }
  const api = {
    LIMIT,
    states,
    validName,
    dimensions,
    grid,
    analyze,
    frames,
    validateAction,
    validate,
    project,
    initial,
    replace,
    gap,
    canSnap,
    candidate,
    snap,
    issues,
    plan,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Proof = api;
})(globalThis);
