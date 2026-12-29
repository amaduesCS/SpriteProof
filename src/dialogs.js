/* All imports are staged here. No mutation of the open document until Apply. */
(() => {
  'use strict';
  const { $, t, tr, el, icon, hint } = UI,
    E = Editor,
    P = Proof;
  const dialog = $('modal'),
    body = $('modalBody'),
    actions = $('modalActions'),
    error = $('modalError');
  const close = () => dialog.close();
  $('close').onclick = close;
  function start(title, wide = false) {
    E.stop();
    $('modalTitle').textContent = title;
    body.replaceChildren();
    actions.replaceChildren();
    error.hidden = true;
    dialog.classList.toggle('wide', wide);
    if (!dialog.open) dialog.showModal();
    body.scrollTop = 0;
  }
  function warn(text) {
    error.textContent = text;
    error.hidden = false;
  }
  function button(text, click, cls = 'outline', id) {
    const b = el('button', cls, text);
    b.onclick = click;
    if (id) b.id = id;
    return b;
  }
  function cancel() {
    return button(t('cancel'), close, 'quiet');
  }
  function field(id, initial, type = 'text') {
    const input = el('input');
    input.id = id;
    input.type = type;
    input.value = initial;
    input.maxLength = 120;
    input.autocomplete = 'off';
    if (type === 'number') {
      input.min = 1;
      input.max = P.LIMIT.count;
    }
    return input;
  }
  function check(label, id) {
    const row = el('label', 'check-row'),
      input = field(id, '', 'checkbox');
    row.append(input, el('span', '', label));
    return row;
  }
  function choice(items, id) {
    const select = el('select');
    select.id = id;
    items.forEach(([value, text]) => select.add(new Option(text, value)));
    return select;
  }
  function heading(label) {
    body.append(el('h3', '', label));
  }
  function note(text) {
    body.append(el('p', '', text));
  }
  function notice(text) {
    body.append(el('div', 'notice', text));
  }
  function confirmLoad(p, demo = false) {
    if (!E.dirty) {
      E.load(p, demo);
      close();
      return;
    }
    start(t('open'));
    note(
      tr(
        '当前项目有未保存的更改。打开其他项目会清除当前撤销记录。',
        'There are unsaved edits. Opening another project also clears undo history.'
      )
    );
    actions.append(
      cancel(),
      button(t('save'), () => E.save()),
      button(
        t('continue'),
        () => {
          E.load(p, demo);
          close();
        },
        'primary',
        'confirmLoad'
      )
    );
  }
  $('open').onclick = () => {
    E.stop();
    $('openFile').click();
  };
  $('openFile').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    start(t('open'));
    note(tr('正在校验项目…', 'Checking project…'));
    const target = body.firstChild;
    try {
      const p = await Files.open(file);
      if (dialog.open && body.firstChild === target) confirmLoad(p);
    } catch (e) {
      if (!dialog.open || body.firstChild !== target) return;
      target.textContent = UI.error(e);
      actions.append(button(t('close'), close));
    }
  };
  $('demo').onclick = () => confirmLoad(Files.example(), true);
  $('rename').onclick = () => {
    start(t('rename'));
    const name = field('newName', E.state.p.name);
    body.append(name);
    const apply = () => {
      if (!P.validName(name.value.trim())) return warn(t('format'));
      E.commit({ ...E.state.p, name: name.value.trim() });
      close();
    };
    name.onkeydown = (e) => {
      if (e.key === 'Enter') apply();
    };
    actions.append(cancel(), button(t('apply'), apply, 'primary'));
    name.select();
  };
  function thumb(f) {
    const k = Math.min(1, 96 / Math.max(f.w, f.h));
    const canvas = FoxArt.canvas(Math.max(1, Math.round(f.w * k)), Math.max(1, Math.round(f.h * k)));
    canvas.className = 'checker';
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(f.canvas, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function importDialog(dropped = []) {
    const { p, ai, demo } = E.state;
    start(t('import'), true);
    let mode = demo ? 'new' : 'add',
      sheet = false,
      files = dropped,
      revision = 0,
      candidate = null;
    const modes = el('div', 'segmented');
    const name = field('actionName', mode === 'new' ? 'Idle' : 'Action ' + (p.actions.length + 1));
    const action = choice(
      p.actions.map((a, i) => [i, a.name]),
      'replaceAction'
    );
    action.value = ai;
    const project = field('docName', tr('我的精灵', 'My sprite'));
    const type = choice(
      [
        ['sequence', tr('PNG 帧序列', 'PNG sequence')],
        ['grid', tr('规则网格图', 'Regular sheet')],
      ],
      'source'
    );
    const cols = field('cols', 4, 'number'),
      rows = field('rows', 2, 'number');
    const input = field('png', '', 'file');
    input.multiple = true;
    input.hidden = true;
    input.accept = '.png,image/png';
    const form = el('div', 'row'),
      size = el('div', 'row');
    function labeled(text, control) {
      const label = el('label', '', text);
      label.append(control);
      return label;
    }
    const nameLabel = labeled(tr('动作名', 'Action'), name),
      projectLabel = labeled(tr('项目名', 'Project'), project);
    const replaceLabel = labeled(tr('替换动作', 'Replace action'), action);
    form.append(projectLabel, nameLabel, replaceLabel, labeled(tr('素材类型', 'Source'), type));
    size.append(labeled(tr('列数', 'Columns'), cols), labeled(tr('行数', 'Rows'), rows));
    const drop = button('', () => input.click(), '', 'drop');
    drop.innerHTML = icon('upload');
    drop.append(
      el('strong', '', tr('点选或拖入透明 PNG', 'Choose or drop transparent PNGs')),
      el('small', '', tr('按所选顺序导入，不上传文件', 'Selection order is preserved. Files stay on device.'))
    );
    const detail = el('p'),
      title = el('div', 'row');
    const sort = button(
      tr('按文件名排序', 'Sort by name'),
      () => {
        files.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
        read();
      },
      'quiet',
      'sort'
    );
    title.append(detail, el('div', 'grow'), sort);
    const list = el('div');
    list.id = 'previewList';
    const retention = check(
      tr(
        '已逐帧核对左侧旧图与右侧新图，保留原有锚点和触地状态',
        'I checked each old → new pair. Keep anchors and contact states.'
      ),
      'verified'
    );
    const hintText = el('p');
    const apply = button(t('apply'), commit, 'primary', 'applyImport');
    const validate = () => {
      const ok = !!candidate && (mode !== 'replace' || $('verified').checked);
      apply.disabled = !ok;
    };
    body.append(
      modes,
      el('h3', '', tr('导入设置', 'Import settings')),
      form,
      size,
      input,
      drop,
      title,
      list,
      hintText,
      retention
    );
    actions.append(cancel(), apply);
    $('verified').onchange = validate;
    for (const [key, text] of [
      ['new', tr('新建项目', 'New project')],
      ['add', tr('添加动作', 'Add action')],
      ['replace', tr('换图重导', 'Reimport')],
    ]) {
      const b = button(
        text,
        () => {
          mode = key;
          configure();
        },
        '',
        'mode-' + key
      );
      modes.append(b);
    }
    function configure() {
      for (const b of modes.children) b.classList.toggle('active', b.id === 'mode-' + mode);
      projectLabel.hidden = mode !== 'new';
      nameLabel.hidden = mode === 'replace';
      replaceLabel.hidden = mode !== 'replace';
      list.classList.toggle('pairs', mode === 'replace');
      retention.hidden = mode !== 'replace';
      if (mode === 'replace') {
        const old = p.actions[+action.value].source;
        type.value = old.type;
        if (old.type === 'grid') {
          cols.value = old.cols;
          rows.value = old.rows;
        }
      } else if (mode === 'add' && p.actions.some((a) => a.name === name.value)) {
        name.value =
          p.actions.length === 1 && p.actions[0].name === 'Idle'
            ? 'Walk'
            : 'Action ' + (p.actions.length + 1);
      }
      type.disabled = mode === 'replace';
      if (mode === 'replace')
        hintText.textContent = tr(
          '必须匹配原动作的帧名、顺序、帧数与尺寸。新旧像素都改变时，程序无法判断姿势是否换序。',
          'Names, order, count and dimensions must match. Manually verify poses when the pixels have changed.'
        );
      else
        hintText.textContent = tr(
          '新帧默认待复核。第一张非空帧的水平中心和可见底边作为项目基准。',
          'New frames require review. The first visible frame sets the project center and baseline.'
        );
      read();
    }
    function changed() {
      candidate = null;
      error.hidden = true;
      $('verified').checked = false;
      validate();
      list.replaceChildren();
      detail.textContent = '';
    }
    async function read() {
      const rev = ++revision;
      changed();
      sheet = type.value === 'grid';
      size.hidden = !sheet;
      input.multiple = !sheet;
      sort.hidden = sheet || files.length < 2;
      if (!files.length) return;
      detail.textContent = tr('正在检查…', 'Checking…');
      try {
        const incoming = await Files.readAction(
          files,
          'Preview',
          sheet ? { cols: cols.valueAsNumber, rows: rows.valueAsNumber } : null
        );
        if (rev !== revision || !dialog.open || !list.isConnected) return;
        const old = mode === 'replace' ? p.actions[+action.value] : null;
        if (old) {
          incoming.name = old.name;
          candidate = P.replace(old, incoming);
        } else candidate = incoming;
        const count = incoming.frames.length,
          empty = incoming.frames.filter((f) => !f.info.bounds).length;
        detail.textContent =
          count +
          ' ' +
          t('frames') +
          (empty ? ' · ' + t('empty') + ' ' + empty : '') +
          (old ? ' · ' + tr('旧图 → 新图', 'Old → New') : '');
        incoming.frames.forEach((f, i) => {
          const item = el('div', 'preview');
          if (old) item.append(thumb(old.frames[i]));
          item.append(thumb(f), el('span', 'truncate', f.id));
          item.title = f.id + ' (' + f.w + ' × ' + f.h + ')';
          list.append(item);
        });
        validate();
      } catch (e) {
        if (rev !== revision || !dialog.open || !list.isConnected) return;
        detail.textContent = files.length + ' PNG';
        warn(
          UI.error(e) +
            (mode === 'replace'
              ? tr(' 已拦截替换，可作为新动作导入。', ' Replacement blocked. Import as a new action instead.')
              : '')
        );
      }
    }
    function commit() {
      if (!candidate) return;
      try {
        if (mode === 'replace') {
          const index = +action.value;
          E.commit(
            { ...p, actions: p.actions.map((a, i) => (i === index ? candidate : a)) },
            { ai: index, fi: index === ai ? E.state.fi : 0, scope: -1, demo: false },
            true
          );
          E.toast(tr('已保留锚点和触地状态', 'Anchors and contact states kept'));
        } else {
          const a = { ...candidate, name: name.value.trim() };
          if (mode === 'new') return confirmLoad(P.project(project.value.trim(), a));
          E.commit(
            { ...p, actions: [...p.actions, P.initial(a, p.base)] },
            { ai: p.actions.length, fi: 0, scope: -1, demo: false },
            true
          );
        }
        close();
      } catch (e) {
        warn(UI.error(e));
      }
    }
    input.onchange = () => {
      if (input.files.length) {
        files = Array.from(input.files);
        input.value = '';
        read();
      }
    };
    type.onchange = read;
    action.onchange = configure;
    cols.oninput = rows.oninput = read;
    drop.ondragover = (e) => {
      e.preventDefault();
      drop.classList.add('hovering');
    };
    drop.ondragleave = () => drop.classList.remove('hovering');
    drop.ondrop = (e) => {
      e.preventDefault();
      drop.classList.remove('hovering');
      files = Array.from(e.dataTransfer.files);
      read();
    };
    configure();
  }
  $('import').onclick = () => importDialog();
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    if (!dialog.open && e.dataTransfer.files.length) importDialog(Array.from(e.dataTransfer.files));
  });

  function report() {
    start(t('report'), true);
    const { p, scope } = E.state;
    note(
      tr(
        '勾选要处理的帧，确认触地状态。批量对齐跳过腾空、待复核、像素存疑及手调帧。',
        'Select frames and confirm contact. Batch alignment skips airborne, review, ambiguous and manually positioned frames.'
      )
    );
    const bar = el('div', 'row');
    bar.style.marginTop = '15px';
    const group = choice(
      [[-1, tr('所有动作', 'All actions')], ...p.actions.map((a, i) => [i, a.name])],
      'batchGroup'
    );
    group.value = scope;
    const rows = [];
    const visible = (row) => +group.value === -1 || +group.value === row.ai;
    const selected = (row) => visible(row) && row.box.checked;
    const changeState = (row, state) => {
      row.state.value = state;
      update(row);
    };
    bar.append(
      group,
      button(
        tr('所选标为接地', 'Mark ground'),
        () => {
          for (const row of rows)
            if (selected(row) && row.f.state !== 'air' && row.state.value !== 'air' && row.f.info.bounds)
              changeState(row, 'ground');
        },
        'outline',
        'markGround'
      )
    );
    const table = el('div');
    table.id = 'table';
    const header = el('div', 'table-row'),
      all = field('allRows', '', 'checkbox');
    hint(all, tr('全选可见帧', 'Select visible'));
    header.append(
      all,
      el('span', '', tr('动作 / 帧', 'Action / ID')),
      el('span', '', t('contact')),
      el('span', 'num', tr('偏差 px', 'Gap px')),
      el('span', '', tr('检查', 'Check'))
    );
    table.append(header);
    body.append(bar, table);
    const summary = el('p');
    body.append(summary);
    const describe = () => {
      const picked = rows.filter(selected),
        eligible = picked.filter((row) => P.candidate({ ...row.f, state: row.state.value }));
      const n = rows.filter(visible).length;
      all.checked = n > 0 && n === picked.length;
      all.indeterminate = picked.length > 0 && picked.length < n;
      summary.textContent = tr(
        '已选 ' + picked.length + ' 帧，可批量对齐 ' + eligible.length + ' 帧。',
        'Selected ' + picked.length + ' · Eligible for alignment ' + eligible.length
      );
      $('alignBatch').disabled = !eligible.length;
      $('resetBatch').disabled = !picked.length;
    };
    function update(row) {
      const f = { ...row.f, state: row.state.value };
      const issues = P.issues(f);
      row.info.className = issues.length ? 'warn' : f.state === 'air' ? 'air' : 'good';
      row.info.textContent = issues.length ? t(issues[0]) : f.manual ? tr('手调', 'Manual') : t('ok');
      if (f.manual && issues.length) row.info.textContent += ' ✎';
      row.info.title = issues.map(t).join(' · ');
      row.item.hidden = !visible(row);
      row.delta.textContent = P.gap(f) === null ? '—' : String(P.gap(f));
      row.delta.className = 'num ' + (f.state === 'ground' && P.gap(f) ? 'bad' : '');
    }
    function apply(operation, jump = null) {
      const edits = rows.map((row) => {
        const f = row.f;
        let next = row.state.value === f.state ? f : { ...f, state: row.state.value };
        if (selected(row)) {
          if (operation === 'align' && P.candidate(next)) next = P.snap(next);
          if (operation === 'reset') next = { ...next, anchor: { ...p.base }, manual: false };
        }
        return next;
      });
      if (edits.some((f, i) => f !== rows[i].f)) {
        let index = 0;
        E.modify(() => edits[index++]);
        if (operation === 'reset')
          Stage.draw(E.state.p, E.state.p.actions[E.state.ai].frames[E.state.fi], true);
      }
      if (jump) E.select(jump.ai, jump.fi);
      close();
    }
    p.actions.forEach((a, ai) =>
      a.frames.forEach((f, fi) => {
        const index = rows.length;
        const item = el('div', 'table-row');
        const box = field('pick-' + index, '', 'checkbox');
        box.checked = f.state !== 'air' && !f.manual && !!f.info.bounds;
        hint(box, f.id);
        const state = choice(
          P.states.map((k) => [k, t(k)]),
          'state-' + index
        );
        state.value = f.state;
        state.disabled = !f.info.bounds;
        const delta = el('span'),
          info = el('span');
        const row = { item, f, ai, fi, box, state, info, delta };
        const link = button('', () => apply('state', row), 'quiet');
        hint(link, tr('保存状态并定位', 'Save states and go to') + ' · ' + f.id);
        link.append(thumb(f), el('span', 'truncate', a.name + ' / ' + f.id));
        item.append(box, link, state, delta, info);
        state.onchange = () => {
          box.checked = true;
          update(row);
          describe();
        };
        box.onchange = describe;
        rows.push(row);
        table.append(item);
        update(row);
      })
    );
    all.onchange = () => {
      for (const r of rows.filter(visible)) r.box.checked = all.checked;
      describe();
    };
    group.onchange = () => {
      for (const r of rows) update(r);
      describe();
    };
    bar.lastChild.addEventListener('click', describe);
    actions.append(
      cancel(),
      button(tr('复位所选', 'Reset selected'), () => apply('reset'), 'outline', 'resetBatch'),
      button(tr('保存状态', 'Save states'), () => apply('state'), 'outline', 'saveStates'),
      button(tr('对齐所选', 'Align selected'), () => apply('align'), 'primary', 'alignBatch')
    );
    describe();
  }
  $('batch').onclick = $('report').onclick = report;

  $('export').onclick = () => {
    start(t('export'));
    const { p } = E.state;
    let meta;
    try {
      meta = P.plan(p);
    } catch (e) {
      warn(UI.error(e));
      actions.append(cancel());
      return;
    }
    const n = P.frames(p).filter((f) => P.issues(f).length).length;
    note(
      meta.atlas.width +
        ' × ' +
        meta.atlas.height +
        ' px  ·  ' +
        P.frames(p).length +
        ' ' +
        t('frames') +
        '  ·  ' +
        p.fps +
        ' FPS'
    );
    note(
      tr(
        '按右侧锚点导出。所有帧共用同一支点，保留透明留白。',
        'Exports use the right-hand anchors. Frames share a pivot and keep transparent margins.'
      )
    );
    if (n)
      notice(
        tr(
          '还有 ' + n + ' 帧需要检查。将按当前状态原样导出。',
          n + ' frames need review and will be exported as shown.'
        )
      );
    for (const [type, symbol, title, info] of [
      [
        'godot',
        'play',
        tr('Godot 4 可运行工程', 'Runnable Godot 4 project'),
        tr('ZIP · 解压打开 project.godot，按 F5 预览', 'ZIP · Extract, open project.godot and press F5'),
      ],
      [
        'atlas',
        'layers',
        tr('透明图集与元数据', 'Atlas with metadata'),
        'ZIP · atlas.png + spriteproof.json',
      ],
      ['png', 'file', tr('仅 PNG 图集', 'PNG atlas only'), 'atlas.png'],
      ['json', 'list', tr('仅 JSON 元数据', 'JSON metadata'), 'spriteproof.json'],
    ]) {
      const btn = button(
        '',
        async () => {
          const buttons = body.querySelectorAll('button');
          buttons.forEach((b) => (b.disabled = true));
          try {
            const pair = await Files.bundle(p, type);
            if (dialog.open && btn.isConnected) {
              Files.download(...pair);
              close();
              E.toast(t('done'));
            }
          } catch (e) {
            warn(UI.error(e));
          } finally {
            buttons.forEach((b) => (b.disabled = false));
          }
        },
        'option outline',
        'out-' + type
      );
      btn.innerHTML = icon(symbol);
      const text = el('span', '', title);
      text.append(el('small', '', info));
      btn.append(text);
      btn.insertAdjacentHTML('beforeend', icon('download'));
      body.append(btn);
    }
    actions.append(button(t('report'), report, 'quiet'), cancel());
  };
  $('help').onclick = $('keys').onclick = () => {
    start(t('keys') + ' · ' + t('contact'));
    note(
      tr(
        '左图使用项目基准，右图使用本帧锚点。锚点从原图左上角起算。正偏差表示悬空，负偏差表示下沉。',
        'The left uses the project reference. The right uses the frame anchor measured from the image’s top left. Positive gaps float above ground, negative gaps sink below.'
      )
    );
    note(t('reviewHint') + ' ' + t('airHint'));
    note(
      tr(
        '脚底取非透明像素的最低边。若有阴影、武器或特效，请目检后手动调整。复位恢复项目基准。',
        'The last non-transparent row may include effects, weapons or shadows. Inspect visually and adjust manually. Reset returns to the project reference.'
      )
    );
    heading(t('keys'));
    for (const [key, label] of [
      ['Space', t('toggle')],
      ['← →', t('step')],
      ['Shift + ← ↑ ↓ →', t('nudge')],
      ['⌘ / Ctrl + Z', t('undo')],
      ['⌘ / Ctrl + Shift + Z', t('redo')],
      ['⌘ / Ctrl + S', t('save')],
    ]) {
      const row = el('div', 'row');
      row.append(el('kbd', '', key), el('span', 'grow'), el('small', '', label));
      body.append(row);
    }
    heading(tr('手动调整', 'Manual placement'));
    note(t('dragHint'));
    actions.append(button(t('close'), close, 'primary'));
  };
})();
