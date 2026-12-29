/* Both views share a fixed camera. Rounding is done in device pixels. */
window.Stage = (() => {
  const { $, t, hint, icon } = UI;
  let project,
    extent,
    zoom = 1,
    checker = false,
    guide = true,
    current,
    scale = 1;
  let background, drag;
  function camera(p) {
    const reach = { x: 1, up: 1, down: 1 };
    for (const f of Proof.frames(p)) {
      const b = f.info.bounds;
      if (!b) continue;
      for (const a of [p.base, f.anchor]) {
        reach.x = Math.max(reach.x, a.x - b.left, b.right - a.x);
        reach.up = Math.max(reach.up, a.y - b.top);
        reach.down = Math.max(reach.down, b.bottom - a.y);
      }
    }
    return reach;
  }
  function draw(p, f, refit = false) {
    if (!p) return;
    if (!extent || refit) {
      extent = camera(p);
      zoom = 1;
    }
    project = p;
    current = f;
    const w = $('raw').clientWidth,
      h = $('raw').clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const fit = Math.min((w * 0.395) / extent.x, (h * 0.6) / extent.up, (h * 0.165) / extent.down);
    scale = fit * zoom;
    const landscapeWidth = Math.round((192 * w) / h);
    if (!checker && background?.width !== landscapeWidth) background = FoxArt.landscape(landscapeWidth, 192);
    $('fit').textContent = zoom === 1 ? UI.tr('适应', 'Fit') : Math.round(zoom * 100) + '%';
    hint($('fit'), t('fit') + ' · ' + scale.toFixed(2) + '×');
    for (const c of [$('raw'), $('fixed')]) {
      const W = (c.width = Math.round(c.clientWidth * dpr)),
        H = (c.height = Math.round(h * dpr));
      const x = Math.round(W / 2),
        y = Math.round((H * 141) / 192);
      const k = scale * dpr,
        anchor = c.id === 'raw' ? p.base : f.anchor;
      const gap = Proof.gap(f, anchor);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      if (!checker) {
        ctx.drawImage(background, 0, 0, W, H);
        ctx.fillStyle = 'rgba(12,9,26,.6)';
        ctx.beginPath();
        ctx.ellipse(
          x,
          y,
          Math.min(W * 0.2, k * f.w * 0.235),
          Math.max(1, Math.min(4 * dpr, k * 1.4)),
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      const air = f.state === 'air',
        review = f.state === 'review' || f.info.uncertain;
      const accent =
        gap === null ? '#bec2d2' : air ? '#bdc5ff' : review ? '#ffcb86' : gap === 0 ? '#61ffca' : '#ff8e85';
      // Transform from the pivot. Rounding size and offset separately can
      // produce a false one-screen-pixel jump between different frame heights.
      ctx.setTransform(k, 0, 0, k, x, y);
      ctx.drawImage(f.canvas, -anchor.x, -anchor.y);
      if (guide) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const cx = x / dpr,
          gy = y / dpr;
        const line = (a, b, c, d) => {
          ctx.beginPath();
          ctx.moveTo(a, b);
          ctx.lineTo(c, d);
          ctx.stroke();
        };
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.6;
        ctx.shadowColor = '#0a0c1b';
        ctx.shadowBlur = 3;
        ctx.shadowOffsetY = 1;
        ctx.setLineDash([7, 5]);
        line(0, gy, w, gy);
        ctx.setLineDash([]);
        if (gap && !air) {
          const sole = gy - gap * scale;
          const b = f.info.bounds;
          const right = Math.min(w - 17, cx + Math.max(16, (b.right - anchor.x + 4) * scale));
          if (Math.abs(sole - gy) > 5) {
            line(cx - 13 * scale, sole, right + 5, sole);
            line(right, sole, right, gy);
            line(right - 5, gy, right + 5, gy);
          }
        }
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = '#17182a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, gy, 5, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
        line(cx - 8, gy, cx - 3, gy);
        line(cx + 3, gy, cx + 8, gy);
        line(cx, gy - 8, cx, gy - 3);
        line(cx, gy + 3, cx, gy + 8);
      }
      const output = c.parentElement.querySelector('.readout');
      output.style.color = accent;
      const symbol =
        gap === null
          ? 'alert'
          : air
            ? 'wind'
            : review
              ? 'help'
              : gap === 0
                ? 'tick'
                : gap > 0
                  ? 'up'
                  : 'below';
      const state =
        gap === null
          ? 'empty'
          : air
            ? 'air'
            : review
              ? 'review'
              : gap === 0
                ? 'aligned'
                : gap > 0
                  ? 'float'
                  : 'sink';
      const value = (review || air) && gap < 0 ? gap : Math.abs(gap);
      output.innerHTML =
        icon(symbol) +
        '<span>' +
        t(state) +
        '</span>' +
        (gap === null ? '' : '<strong>' + value + ' px</strong>');
    }
  }
  function bind(onStart, onChange) {
    const redraw = () => draw(project, current);
    new ResizeObserver(redraw).observe($('raw'));
    $('guide').onclick = () => {
      guide = !guide;
      $('guide').setAttribute('aria-pressed', guide);
      redraw();
    };
    $('checker').onclick = () => {
      checker = !checker;
      $('checker').setAttribute('aria-pressed', checker);
      $('stages').classList.toggle('grid', checker);
      redraw();
    };
    $('fit').onclick = () => draw(project, current, true);
    $('more').onclick = () => {
      zoom = Math.min(8, zoom * 1.25);
      redraw();
    };
    $('less').onclick = () => {
      zoom = Math.max(0.125, zoom / 1.25);
      redraw();
    };
    $('expand').onclick = () => {
      const full = document.body.classList.toggle('focus');
      $('expand').innerHTML = icon(full ? 'collapse' : 'expand');
      $('expand').setAttribute('aria-pressed', full);
    };
    const c = $('fixed');
    c.onpointerdown = (e) => {
      if (drag || e.button !== 0 || !current.info.bounds) return;
      onStart();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, anchor: current.anchor, scale };
      c.setPointerCapture(e.pointerId);
    };
    function move(e, commit) {
      if (!drag || e.pointerId !== drag.id) return;
      const x = drag.anchor.x - Math.round((e.clientX - drag.x) / drag.scale);
      const y = drag.anchor.y - Math.round((e.clientY - drag.y) / drag.scale);
      onChange(x, y, commit);
      if (commit) drag = null;
    }
    c.onpointermove = (e) => move(e, false);
    c.onpointerup = (e) => move(e, true);
    c.onlostpointercapture = () => {
      if (drag) {
        drag = null;
        onStart();
      }
    };
  }
  return { draw, bind, dragging: () => !!drag };
})();
