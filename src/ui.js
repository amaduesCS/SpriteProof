/* Inline, local line icons and bilingual UI strings. */
window.UI = (() => {
  const paths = {
    down: 'm6 9 6 6 6-6',
    right: 'm9 6 6 6-6 6',
    arrow: 'M3 12h17m-6-6 6 6-6 6',
    close: 'M5 5l14 14M19 5 5 19',
    plus: 'M5 12h14M12 5v14',
    minus: 'M5 12h14',
    undo: 'M9 5 3 11l6 6M3 11h11q7 0 7 8',
    redo: 'M15 5l6 6-6 6m6-6H10q-7 0-7 8',
    save: 'M4 3h12l5 5v13H3V4zM8 3v6h8V3M7 21v-7h10v7',
    globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18',
    download: 'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
    upload: 'M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5',
    restart: 'M3 11a9 9 0 1 1 2 7M3 4v7h7',
    folder: 'M3 20V4h7l2 3h9v13zM3 10h18',
    edit: 'm4 15 12-12 5 5-12 12-6 1zM13 6l5 5',
    checker: 'M3 3h18v18H3zM12 3v18M3 12h18M5 5h5v5H5zM14 14h5v5h-5z',
    guide: 'M2 15h4m3 0h6m3 0h4M12 3v8M8 7l4 4 4-4M3 20h18',
    expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
    collapse: 'M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6',
    exchange: 'M2 8h18l-4-4m6 12H4l4 4',
    film: 'M2 4h20v16H2zM6 4v16m12 0V4M2 9h4m12 0h4M2 15h4m12 0h4',
    prev: 'M5 5v14M19 5 9 12l10 7z',
    next: 'M19 5v14M5 5l10 7-10 7z',
    play: 'M6 4.5q0-2 2-1l12 7.5q1.5 1 0 2L8 20.5q-2 1-2-1z',
    pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
    loop: 'M16 2l4 4-4 4M3 12V9q0-3 3-3h14M8 22l-4-4 4-4m13-2v3q0 3-3 3H4',
    sliders: 'M3 7h3m4 0h11M3 17h11m4 0h3M6 4h4v6H6zM14 14h4v6h-4z',
    file: 'M4 3h16v18H4zM4 16l5-5 5 5 2-2 4 4M16 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0',
    help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3h.01',
    question: 'M7 8a5 5 0 1 1 8 4l-3 2v1m0 4v.5',
    ground: 'M6 4h7v6l6 2v4H5V9zM3 20h18',
    wind: 'M3 8h11a3 3 0 1 0-3-3M2 12h17a2 2 0 1 0-2-2M5 16h8a3 3 0 1 1-3 3',
    align: 'M3 20h18M5 15h14M12 3v8m-4-4 4 4 4-4',
    layers: 'm2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
    activity: 'M2 12h5l3-9 4 18 3-9h5',
    crop: 'M6 2v16h16M2 6h16v16',
    box: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M8 8h8v8H8z',
    list: 'M9 5h12M9 12h12M9 19h12M3 5h1m-1 7h1m-1 7h1',
    keyboard: 'M2 5h20v14H2zM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15h8',
    check: 'm4 12 5 5L20 6',
    tick: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0m-13 0 3 3 5-6',
    up: 'M12 21V3m-7 7 7-7 7 7',
    below: 'M12 3v18m-7-7 7 7 7-7',
    alert: 'M12 3 1 21h22zM12 9v5m0 3h.01',
    lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  };
  const icon = (id) =>
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
    paths[id] +
    '"' +
    (['play', 'pause', 'prev', 'next'].includes(id) ? ' fill="currentColor"' : '') +
    '/></svg>';
  const $ = (id) => document.getElementById(id);
  const strings = {
    demo: ['示例', 'Demo'],
    save: ['保存项目', 'Save project'],
    open: ['打开项目', 'Open project'],
    rename: ['重命名项目', 'Rename project'],
    reload: ['重新载入示例', 'Reload demo'],
    undo: ['撤销', 'Undo'],
    redo: ['重做', 'Redo'],
    import: ['导入素材', 'Import'],
    export: ['导出', 'Export'],
    guide: ['显示地面线', 'Ground guide'],
    checker: ['切换透明棋盘', 'Toggle transparency'],
    less: ['缩小', 'Zoom out'],
    more: ['放大', 'Zoom in'],
    fit: ['适应画面', 'Fit view'],
    expand: ['专注预览', 'Focus preview'],
    before: ['修正前', 'Original'],
    after: ['修正后', 'Adjusted'],
    drag: ['拖动角色以调整锚点', 'Drag the sprite to adjust its anchor'],
    play: ['播放', 'Play'],
    pause: ['暂停', 'Pause'],
    loop: ['循环播放', 'Loop playback'],
    prev: ['上一帧', 'Previous frame'],
    next: ['下一帧', 'Next frame'],
    timeline: ['时间轴', 'Timeline'],
    props: ['当前帧', 'Current frame'],
    contact: ['触地状态', 'Contact'],
    ground: ['接地', 'Ground'],
    air: ['腾空', 'Airborne'],
    review: ['待复核', 'Review'],
    anchor: ['锚点坐标', 'Anchor'],
    reset: ['复位', 'Reset'],
    snap: ['对齐脚底', 'Align feet'],
    batch: ['批量', 'Batch'],
    checks: ['落点检查', 'Foot check'],
    was: ['原始偏差', 'Original gap'],
    now: ['当前偏差', 'Current gap'],
    crop: ['裁边风险', 'Clipping risk'],
    bounds: ['可见区域', 'Visible area'],
    report: ['全部帧检查', 'Inspect all frames'],
    local: ['仅本地运行', 'Local only'],
    toggle: ['播放 / 暂停', 'Play / pause'],
    step: ['逐帧', 'Step'],
    arrows: ['方向键', 'Arrows'],
    nudge: ['微调位置', 'Nudge sprite'],
    keys: ['快捷键', 'Shortcuts'],
    close: ['关闭', 'Close'],
    all: ['动作连播', 'Sequence'],
    frames: ['帧', 'frames'],
    actions: ['个动作', 'actions'],
    float: ['悬空', 'Above'],
    sink: ['下沉', 'Below'],
    aligned: ['已接地', 'Grounded'],
    fixed: ['已修正', 'Corrected'],
    ok: ['正常', 'OK'],
    safe: ['安全', 'Low'],
    empty: ['空帧', 'Empty'],
    edge: ['贴边', 'At edge'],
    weak: ['落点存疑', 'Unclear'],
    offset: ['有偏差', 'Offset'],
    left: ['左', 'left'],
    top: ['上', 'top'],
    right: ['右', 'right'],
    bottom: ['下', 'bottom'],
    emptyHint: [
      '此帧完全透明，保留帧位并跳过对齐。',
      'This frame is transparent. Its slot is kept and alignment is skipped.',
    ],
    weakHint: [
      '底部像素可能是阴影、特效或零散像素。请手动调整。',
      'The lowest pixels may be shadows or effects. Adjust by hand.',
    ],
    edgeHint: [
      '可见像素距边界不足 2 px，请先确认原图未被裁切。',
      'Opaque pixels lie within 2 px of an edge. Check for source clipping.',
    ],
    reviewHint: [
      '请判断脚是否应接地。只有明确接地的帧才能对齐。',
      'Decide whether the foot should touch the ground. Only confirmed ground frames can be aligned.',
    ],
    airHint: ['保留腾空高度，跳过脚底对齐。', 'Airborne height is preserved. Alignment is disabled.'],
    dragHint: [
      '拖动右侧角色，或按 Shift + 方向键微调。',
      'Drag in the right view or use Shift + arrows to nudge.',
    ],
    cancel: ['取消', 'Cancel'],
    apply: ['应用', 'Apply'],
    continue: ['继续', 'Continue'],
    saved: ['已生成项目文件', 'Project file prepared'],
    opened: ['已打开项目', 'Project opened'],
    done: ['已生成导出文件', 'Export prepared'],
    error: [
      '处理失败，原项目仍保留。请检查文件。',
      'Could not process the file. The original project is intact.',
    ],
    size: [
      '超出限制。最多 240 帧、每帧 2048 × 2048、总计 1200 万像素、输入 80 MiB。',
      'Limits are 240 frames, 2048 × 2048 per frame, 12 MP total and 80 MiB input.',
    ],
    atlasSize: [
      '统一画布过大，请缩小素材或锚点间距。',
      'Atlas too large. Reduce source sizes or anchor distances.',
    ],
    grid: [
      '网格必须整除原图，行列数为正整数，最多 240 格。',
      'Use positive integer grid dimensions that divide the sheet exactly, at most 240 cells.',
    ],
    image: ['不是有效的 PNG 文件。', 'Invalid PNG file.'],
    format: [
      '项目格式或名称无效，请检查名称和文件。',
      'Invalid project or name. Check the name and file format.',
    ],
    one: ['网格模式只能选择一张 PNG。', 'Select one PNG for a sheet.'],
    emptySet: ['所有帧都为空，无法建立基准。', 'No visible frame to establish a reference.'],
    duplicate: ['存在重复的动作名或帧标识。', 'Duplicate action or frame ID.'],
    identity: ['动作名或帧标识已改变。', 'Action or frame identity changed.'],
    order: ['帧顺序变化，请先恢复原顺序。', 'Frame order changed. Restore the original order first.'],
    count: ['帧数不同。', 'Frame count changed.'],
    resize: ['帧尺寸变化。', 'Frame dimensions changed.'],
    layout: ['素材类型、图集名称或网格结构不同。', 'Source type, sheet name or grid changed.'],
    swap: [
      '发现旧帧像素出现在其他位置，请检查是否换序。',
      'Previous pixels appeared at a different index. Check for reordered frames.',
    ],
    blankChange: ['空帧位置发生变化。', 'Transparent frame positions changed.'],
  };
  let english = false;
  const t = (key) => strings[key]?.[english ? 1 : 0] ?? key;
  const tr = (zh, en) => (english ? en : zh);
  function language(switching = false) {
    if (switching) english = !english;
    document.documentElement.lang = tr('zh-CN', 'en');
    document.querySelectorAll('[data-t]').forEach((el) => (el.textContent = t(el.dataset.t)));
    document.querySelectorAll('[data-hint]').forEach((el) => hint(el, t(el.dataset.hint)));
    document.querySelectorAll('[data-icon]').forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
    $('language').querySelector('span').textContent = tr('EN', '中文');
    hint($('language'), tr('English', '中文'));
  }
  function hint(el, label) {
    el.title = label;
    el.setAttribute('aria-label', label);
  }
  function el(tag, cls, label) {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (label !== undefined) item.textContent = label;
    return item;
  }
  return {
    $,
    icon,
    t,
    tr,
    language,
    hint,
    el,
    error: (e) => (strings[e.message] ? t(e.message) : t('error')),
  };
})();
