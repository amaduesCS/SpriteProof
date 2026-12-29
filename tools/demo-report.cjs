// Capture the actual command responses. Keep the sample report reproducible.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
function run(status, ...args) {
  const result = spawnSync(process.execPath, [path.join(root, 'bin/spriteproof'), ...args, '--json'], {
    encoding: 'utf8',
  });
  assert.equal(result.status, status, result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spriteproof-demo-'));
try {
  const before = run(1, 'inspect', '@demo');
  const fixed = run(0, 'align', '@demo', '--ground', '--out', path.join(tmp, 'fixed.spriteproof.json'));
  const doc = [
    '# SpriteProof ' + before.version + ' · Ember',
    '',
    '[完整 JSON / Full JSON](inspect-demo.json) · [接地配置 / Input](../examples/ember.json)',
    '',
    '从 `inspect @demo` 到 `align @demo --ground`，' +
      before.summary.frames +
      ' 帧中修正了 ' +
      fixed.changedFrames +
      ' 帧。偏差为正表示悬空。第 4 张行走帧保留了刻意的腾空高度。',
    '',
    'The CLI aligned ' +
      fixed.changedFrames +
      ' of ' +
      before.summary.frames +
      ' frames. Positive gaps are above the baseline. Walk frame 04 keeps its intentional lift.',
    '',
    '| 动作 / Action | 帧 / ID | 状态 / State | 原偏差 / Gap (px) | 修正后 / Result (px) | 锚点 / X,Y | 处理 / Decision |',
    '| --- | --- | --- | ---: | ---: | --- | --- |',
  ];
  before.actions.forEach((a, i) =>
    a.frames.forEach((f, j) => {
      const g = fixed.actions[i].frames[j];
      const decision = f.canAutoFix
        ? 'Align'
        : f.protectedBy === 'air'
          ? 'Keep lift'
          : f.manual
            ? 'Keep manual'
            : 'OK';
      doc.push(
        '| ' +
          [a.name, f.id, f.state, f.gap, g.gap, [g.anchor.x, g.anchor.y].join(', '), decision].join(' | ') +
          ' |'
      );
    })
  );
  doc.push(
    '',
    '`inspect` → ' +
      before.status +
      ' (' +
      before.exitCode +
      ') · `align` → ' +
      fixed.status +
      ' (' +
      fixed.exitCode +
      ')',
    ''
  );
  for (const [name, content] of [
    ['json', JSON.stringify(before, null, 2) + '\n'],
    ['md', doc.join('\n')],
  ]) {
    const file = path.join(root, 'docs', 'inspect-demo.' + name);
    if (process.argv.includes('--check')) assert.equal(fs.readFileSync(file, 'utf8'), content);
    else fs.writeFileSync(file, content);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
