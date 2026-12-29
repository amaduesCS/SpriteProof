window.Editor = (() => {
  'use strict';
  const { $, t, tr, hint, language, icon, el } = UI,
    P = Proof;
  let s = { p: Files.example(), ai: 1, fi: 0, scope: -1, demo: true };
  const history = [],
    future = [],
    thumbnails = new WeakMap();
  let saved = s.p,
    timer,
    notice,
    tiles = [],
    clips = [];
  const current = () => s.p.actions[s.ai].frames[s.fi];
  const address = (ai, fi) => s.p.actions.slice(0, ai).reduce((n, a) => n + a.frames.length, fi);
  const num = (n) => String(n).padStart(2, '0');
  const joinCount = (n, key) => n + ' ' + t(key);
  function toast(text) {
    clearTimeout(notice);
    $('toast').textContent = text;
    $('toast').hidden = false;
    notice = setTimeout(() => ($('toast').hidden = true), 3100);
  }
  function controls() {
    $('play').innerHTML = icon(timer ? 'pause' : 'play');
    hint($('play'), t(timer ? 'pause' : 'play') + ' (Space)');
    $('undo').disabled = !history.length;
    $('redo').disabled = !future.length;
    $('projectName').textContent = s.p.name;
    $('sample').hidden = !s.demo;
    document.title = (s.p === saved ? '' : '* ') + s.p.name + ' · SpriteProof';
  }
  function stop() {
    clearTimeout(timer);
    timer = null;
    controls();
  }
  function step(delta, auto = false) {
    const actions = s.p.actions,
      n = actions.length;
    let { ai, fi, scope } = s;
    fi += delta;
    if (fi < 0 || fi >= actions[ai].frames.length) {
      if (auto && (scope >= 0 || ai === n - 1) && $('loop').getAttribute('aria-pressed') === 'false')
        return stop();
      if (scope < 0) ai = (ai + delta + n) % n;
      fi = delta > 0 ? 0 : actions[ai].frames.length - 1;
    }
    select(ai, fi, auto);
  }
  function togglePlay() {
    if (timer) return stop();
    const tick = () => {
      step(1, true);
      if (timer) timer = setTimeout(tick, 1000 / s.p.fps);
    };
    timer = setTimeout(tick, 1000 / s.p.fps);
    controls();
  }
  function select(ai, fi, auto = false) {
    if (!auto) stop();
    if (s.scope !== -1) s.scope = ai;
    s.ai = ai;
    s.fi = fi;
    highlight();
  }
  function scope(i) {
    stop();
    s.scope = i;
    s.ai = Math.max(0, i);
    s.fi = 0;
    highlight();
  }
  function rebuild(refit = false) {
    $('fps').value = s.p.fps;
    $('summary').textContent =
      joinCount(s.p.actions.length, 'actions') + '  ·  ' + joinCount(P.frames(s.p).length, 'frames');
    $('clips').replaceChildren();
    clips = [null, ...s.p.actions].map((a, i) => {
      const btn = el('button');
      if (!a) btn.innerHTML = icon('exchange') + t('all');
      else btn.textContent = a.name;
      btn.onclick = () => scope(i - 1);
      $('clips').append(btn);
      return btn;
    });
    tiles = [];
    $('timeline').replaceChildren();
    s.p.actions.forEach((a, ai) => {
      const group = el('div', 'group');
      group.style.flex = a.frames.length + ' 0 ' + (64 * a.frames.length - 6) + 'px';
      const label = el('div', 'group-label');
      label.append(el('span', '', a.name), el('span', '', joinCount(a.frames.length, 'frames')));
      const strip = el('div', 'tiles');
      group.append(label, strip);
      $('timeline').append(group);
      tiles[ai] = a.frames.map((f, fi) => {
        const btn = el('button', 'tile');
        hint(btn, a.name + ' / ' + f.id + ' · ' + t(f.state));
        let c = thumbnails.get(f.canvas);
        if (!c) {
          const ratio = Math.min(1, 180 / Math.max(f.w, f.h));
          c = FoxArt.canvas(Math.max(1, Math.round(f.w * ratio)), Math.max(1, Math.round(f.h * ratio)));
          c.getContext('2d').drawImage(f.canvas, 0, 0, c.width, c.height);
          thumbnails.set(f.canvas, c);
        }
        const index = el('span', 'index', num(fi + 1));
        if (P.issues(f).length) index.prepend(el('b', 'dot'));
        else if (f.state === 'air') index.insertAdjacentHTML('afterbegin', icon('wind'));
        btn.append(c, index);
        btn.onclick = () => select(ai, fi);
        strip.append(btn);
        return btn;
      });
    });
    controls();
    highlight(refit);
  }
  function highlight(refit = false) {
    const { ai, fi, scope, p } = s;
    const count = P.frames(p).length;
    const i = address(ai, fi) + 1;
    $('frameBadge').textContent = '#' + num(i);
    $('counter').textContent = num(i) + ' / ' + num(count);
    $('total').textContent = joinCount(count, 'frames');
    clips.forEach((b, j) => {
      b.classList.toggle('active', scope === j - 1);
      b.setAttribute('aria-pressed', scope === j - 1);
    });
    $('timeline')
      .querySelectorAll('.group')
      .forEach((g, j) => g.classList.toggle('live', j === ai));
    $('timeline').querySelector('.selected')?.classList.remove('selected');
    revealCurrent();
    inspect(current());
    Stage.draw(p, current(), refit);
  }
  function revealCurrent() {
    const tile = tiles[s.ai][s.fi],
      scroll = $('timeline');
    tile.classList.add('selected');
    const bounds = scroll.getBoundingClientRect(),
      b = tile.getBoundingClientRect();
    if (b.left < bounds.left - 1 || b.right > bounds.right + 1)
      scroll.scrollLeft += b.left - bounds.left - (bounds.width - b.width) / 2;
  }
  function inspect(f) {
    $('filename').textContent = f.id;
    $('filename').title = f.id;
    $('dimensions').textContent = f.w + ' × ' + f.h;
    const { bounds: b, uncertain, edges } = f.info;
    const gap = P.gap(f),
      was = P.gap(f, s.p.base),
      air = f.state === 'air',
      review = f.state === 'review';
    document.querySelectorAll('#contact button').forEach((btn) => {
      const active = btn.dataset.state === f.state;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active);
      btn.disabled = !b;
    });
    for (const axis of ['x', 'y']) $(axis).value = f.anchor[axis];
    $('reset').disabled = !f.manual && ['x', 'y'].every((k) => s.p.base[k] === f.anchor[k]);
    $('snap').disabled = !P.canSnap(f);
    const warning = !b
      ? 'emptyHint'
      : edges.length
        ? 'edgeHint'
        : uncertain
          ? 'weakHint'
          : review
            ? 'reviewHint'
            : air
              ? 'airHint'
              : null;
    hint($('snap'), t(warning || 'snap'));
    $('warning').hidden = !warning;
    $('warning').textContent = warning ? t(warning) : '';
    const status = !b
      ? 'empty'
      : uncertain
        ? 'weak'
        : review
          ? 'review'
          : air
            ? 'air'
            : gap !== 0
              ? 'offset'
              : was !== 0
                ? 'fixed'
                : 'ok';
    const tone = ['ok', 'fixed'].includes(status)
      ? 'good'
      : status === 'air'
        ? 'air'
        : status === 'offset'
          ? 'bad'
          : 'warn';
    $('status').className = 'badge ' + tone;
    $('status').innerHTML = icon(tone === 'good' ? 'check' : tone === 'air' ? 'wind' : 'alert') + t(status);
    for (const [id, value] of [
      ['was', was],
      ['now', gap],
    ]) {
      $(id).className = !b ? '' : air ? 'air' : value === 0 ? 'good' : 'bad';
      $(id).innerHTML = !b ? '—' : (value > 0 ? '+' : '') + value + '<span>px</span>';
    }
    $('bounds').textContent = b ? b.right - b.left + ' × ' + (b.bottom - b.top) + ' px' : '—';
    $('bounds').title = b ? '[' + b.left + ', ' + b.top + '] — [' + b.right + ', ' + b.bottom + ']' : '';
    $('crop').className = !b ? '' : edges.length ? 'warn' : 'good';
    $('crop').innerHTML = !b
      ? '—'
      : edges.length
        ? t('edge') + ' · ' + edges.map(t).join(' ')
        : icon('tick') + t('safe');
  }
  // Immutable frames let undo share unmodified canvases. Bound retained pixels
  // when several large replacement sets have been loaded.
  function trimHistory() {
    if (history.length > 60) history.shift();
    const seen = new Set();
    let pixels = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      for (const f of P.frames(history[i].p))
        if (!seen.has(f.canvas)) {
          seen.add(f.canvas);
          pixels += f.w * f.h;
        }
      if (pixels > 32_000_000) {
        history.splice(0, i + 1);
        break;
      }
    }
  }
  function commit(p, opts = {}, refit = false) {
    P.validate(p);
    stop();
    history.push({ ...s });
    future.length = 0;
    trimHistory();
    s = { ...s, ...opts, p };
    rebuild(refit);
  }
  function load(p, demo = false) {
    P.validate(p);
    stop();
    s = { p, ai: demo ? 1 : 0, fi: 0, scope: -1, demo };
    const view = p.view;
    if (
      view &&
      Number.isInteger(view.ai) &&
      Number.isInteger(view.fi) &&
      p.actions[view.ai]?.frames[view.fi]
    ) {
      s.ai = view.ai;
      s.fi = view.fi;
      s.scope = view.single ? s.ai : -1;
    }
    $('toast').hidden = true;
    saved = p;
    history.length = future.length = 0;
    rebuild(true);
  }
  function undo(back = true) {
    stop();
    const [from, to] = back ? [history, future] : [future, history];
    if (!from.length) return;
    to.push({ ...s });
    s = from.pop();
    rebuild(true);
  }
  function modify(fn) {
    commit({
      ...s.p,
      actions: s.p.actions.map((a, ai) => ({ ...a, frames: a.frames.map((f, fi) => fn(f, ai, fi)) })),
    });
  }
  function edit(fn) {
    modify((f, i, j) => (i === s.ai && j === s.fi ? fn(f) : f));
  }
  const clamp = (v) => Math.max(-P.LIMIT.anchor, Math.min(P.LIMIT.anchor, Math.round(v)));
  function anchor(x, y, persist = true) {
    const f = current();
    if (![x, y].every(Number.isFinite)) return inspect(f);
    const next = { ...f, anchor: { x: clamp(x), y: clamp(y) }, manual: true };
    if (persist && (f.anchor.x !== next.anchor.x || f.anchor.y !== next.anchor.y)) edit(() => next);
    else {
      inspect(next);
      Stage.draw(s.p, next);
    }
  }
  function axes() {
    $('axes').replaceChildren();
    ['x', 'y'].forEach((k) => {
      const stepper = el('div', 'stepper');
      const input = el('input');
      input.type = 'number';
      input.min = -P.LIMIT.anchor;
      input.max = P.LIMIT.anchor;
      input.id = k;
      hint(input, t('anchor') + ' ' + k.toUpperCase());
      const update = (v) => anchor(k === 'x' ? v : current().anchor.x, k === 'y' ? v : current().anchor.y);
      input.onfocus = stop;
      input.onchange = () => update(input.valueAsNumber);
      input.onkeydown = (e) => {
        if (e.key === 'Enter') input.blur();
      };
      const step = (n) => {
        const btn = el('button', 'icon');
        btn.innerHTML = icon(n === 1 ? 'plus' : 'minus');
        hint(btn, k.toUpperCase() + (n === 1 ? ' +1' : ' −1'));
        btn.onclick = () => update(current().anchor[k] + n);
        return btn;
      };
      stepper.append(el('b', '', k.toUpperCase()), step(-1), input, step(1));
      $('axes').append(stepper);
    });
  }
  function save() {
    try {
      const view = { ai: s.ai, fi: s.fi, single: s.scope !== -1 };
      Files.download(Files.serialize({ ...s.p, view }), s.p.name + '.spriteproof.json');
      saved = s.p;
      controls();
      toast(t('saved'));
    } catch (e) {
      toast(UI.error(e));
    }
  }
  function menu(open) {
    $('projectMenu').hidden = !open;
    $('projectBtn').setAttribute('aria-expanded', open);
  }
  function init() {
    language();
    axes();
    for (let i = 1; i <= 30; i++) $('fps').add(new Option(i + ' FPS', i));
    $('fps').onchange = () => {
      const playing = !!timer;
      commit({ ...s.p, fps: +$('fps').value });
      if (playing) togglePlay();
    };
    $('projectBtn').onclick = () => menu($('projectMenu').hidden);
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#projectBtn')) menu(false);
    });
    $('language').onclick = () => {
      language(true);
      axes();
      rebuild();
    };
    $('undo').onclick = () => undo();
    $('redo').onclick = () => undo(false);
    $('prev').onclick = () => step(-1);
    $('next').onclick = () => step(1);
    $('play').onclick = togglePlay;
    $('loop').onclick = () =>
      $('loop').setAttribute('aria-pressed', $('loop').getAttribute('aria-pressed') !== 'true');
    $('save').onclick = save;
    $('saveAs').onclick = save;
    $('contact')
      .querySelectorAll('button')
      .forEach(
        (btn) =>
          (btn.onclick = () => {
            if (current().state !== btn.dataset.state) edit((f) => ({ ...f, state: btn.dataset.state }));
          })
      );
    $('snap').onclick = () => {
      if (P.canSnap(current())) {
        if (P.gap(current()) === 0 && !current().manual) return toast(t('aligned'));
        edit(P.snap);
      }
    };
    $('reset').onclick = () => edit((f) => ({ ...f, anchor: { ...s.p.base }, manual: false }));
    document
      .querySelectorAll('aside button,#axes button')
      .forEach((btn) => btn.addEventListener('pointerdown', stop));
    document.addEventListener('keydown', (e) => {
      if ($('modal').open || Stage.dragging()) return;
      if (e.key === 'Escape') {
        menu(false);
        if (document.body.classList.contains('focus')) $('expand').click();
      }
      if (e.target.matches('input,select,textarea')) return;
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === 's') {
          e.preventDefault();
          save();
        }
        if (e.key.toLowerCase() === 'z') {
          e.preventDefault();
          undo(!e.shiftKey);
        }
        return;
      }
      const deltas = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) togglePlay();
      }
      if (e.key in deltas) {
        const [dx, dy] = deltas[e.key];
        e.preventDefault();
        if (e.shiftKey) anchor(current().anchor.x - dx, current().anchor.y - dy);
        else if (dx) step(dx);
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
    });
    window.addEventListener('beforeunload', (e) => {
      if (s.p !== saved) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
    Stage.bind(() => {
      stop();
      highlight();
    }, anchor);
    rebuild(true);
    new ResizeObserver(revealCurrent).observe($('timeline'));
  }
  init();
  return {
    get state() {
      return s;
    },
    get dirty() {
      return s.p !== saved;
    },
    load,
    commit,
    modify,
    select,
    stop,
    toast,
    save,
    scope,
    num,
  };
})();
