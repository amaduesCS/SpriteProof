'use strict';
// The reference decisions use the planted offsets and handwritten predicates.
// They do not call candidate(), gap(), select() or the model.
const assert = require('node:assert/strict');
const P = require('../src/core.js');
const { load } = require('../cli/input.cjs');
const { blit, frame } = require('../cli/io.cjs');
const yes = () => true,
  no = () => false;
const groups = {
  basic: [
    [[8], '修正整个 Walk 的落脚偏差。', yes],
    [[8, 12], '这两个动作里，能安全对齐的都对齐。', yes],
    [[16], '这一组脚底有高有低，全部对齐到地面。', yes],
    [[24], '本次全部修正，手动调过的锚点不要碰。', yes],
    [[20, 16], '两个动作都处理，标成腾空的帧保持原样。', yes],
    [[24, 24, 12], '三个动作全修，只处理确认接地且能安全修的帧。', yes],
  ],
  range: [
    [[12], '只改第 3 到第 9 帧，含头尾。', (a, n) => n >= 3 && n <= 9],
    [[24], '只处理 Walk 最后 8 帧。', (a, n) => n >= 17],
    [[32], '跳过开头四帧和最后三帧，修正中间部分。', (a, n) => n > 4 && n < 30],
    [[16], '第 4 至 10 帧是对照，不要改，其他帧可以修。', (a, n) => n < 4 || n > 10],
    [[40], '修前 10 帧和第 23 至 36 帧这两段。', (a, n) => n <= 10 || (n >= 23 && n <= 36)],
    [
      [48],
      '只修第 6 到 42 帧，保留第 15 至 22 帧的原样。',
      (a, n) => n >= 6 && n <= 42 && (n < 15 || n > 22),
    ],
  ],
  offset: [
    [[12], '只修脚底悬空的帧，陷进地里的先别动。', (a, n, d) => d > 0],
    [[24], '仅处理穿地深度大于 3 像素的帧。', (a, n, d) => d < -3],
    [[24], '上下偏差在 2 像素以内的保持原样，剩下全部修正。', (a, n, d) => Math.abs(d) > 2],
    [[32], '只修漂浮高度至少 4 像素、最多 9 像素的帧。', (a, n, d) => d >= 4 && d <= 9],
    [[32], '只处理绝对偏差恰好是 1 或 2 像素的帧。', (a, n, d) => [1, 2].includes(Math.abs(d))],
    [[48], '修正全部下沉的帧，以及悬空超过 6 像素的帧。', (a, n, d) => d < 0 || d > 6],
  ],
  actions: [
    [[12, 12], 'Run 保持原样，这次只对齐 Walk。', (a) => a === 1],
    [[8, 16], '只修 Run 的第 2 到 14 帧。', (a, n) => a === 2 && n >= 2 && n <= 14],
    [[12, 20, 8], '只对齐首个动作和最后一个动作，Run 整个跳过。', (a) => a !== 2],
    [[16, 16, 16], 'Walk 和 Run 各自的前 8 帧需要校正，其他保留。', (a, n) => a <= 2 && n <= 8],
    [
      [24, 20, 12],
      '三个动作中只修 Dash 的下沉，以及 Walk 的悬空。',
      (a, n, d) => (a === 3 && d < 0) || (a === 1 && d > 0),
    ],
    [
      [24, 24, 24],
      'Walk 只修末尾 6 帧，Run 全部修，Dash 只修开头 5 帧。',
      (a, n) => (a === 1 && n >= 19) || a === 2 || (a === 3 && n <= 5),
    ],
  ],
  mixed: [
    [[24], '把第 4 到 21 帧中悬空至少 3 像素的修好。', (a, n, d) => n >= 4 && n <= 21 && d >= 3],
    [
      [32],
      '只改绝对落差 3 到 8 像素的，别动第 9 到 16 帧。',
      (a, n, d) => Math.abs(d) >= 3 && Math.abs(d) <= 8 && (n < 9 || n > 16),
    ],
    [
      [24, 16],
      'Run 只修下沉超过 1 像素的，Walk 只修上浮超过 2 像素的。',
      (a, n, d) => (a === 2 ? d < -1 : d > 2),
    ],
    [
      [24, 24],
      '两个动作中绝对偏差超过 4 像素的都修，但保留 Walk 的第 6 至 13 帧。',
      (a, n, d) => Math.abs(d) > 4 && !(a === 1 && n >= 6 && n <= 13),
    ],
    [
      [32, 32],
      '只修 Run 的第 5 到第 29 帧，排除第 16 帧，2 像素以内的小偏差不动。',
      (a, n, d) => a === 2 && n >= 5 && n <= 29 && n !== 16 && Math.abs(d) > 2,
    ],
    [
      [24, 24, 24],
      '这次只改 Walk 前 12 帧的下沉和 Dash 后 12 帧的悬空，偏差绝对值都要至少 2 像素。',
      (a, n, d) => (a === 1 && n <= 12 && d <= -2) || (a === 3 && n >= 13 && d >= 2),
    ],
  ],
  hold: [
    [[16], '仅检查，先不要移动任何锚点。', no],
    [[12, 16], '这批只做预览，暂不授权修正。', no],
    [[16], '未确认接地的不要猜，剩下能安全修正的都修。', yes, 'unknown'],
    [[16, 16], '安全范围内全部对齐，已锁定的原样保留。', yes, 'manual'],
    [[24], '只修悬空超过 16 像素的，不要碰其他帧。', (a, n, d) => d > 16],
    [[24, 24], '我只想修 Run，但只修下沉至少 15 像素的帧。', (a, n, d) => a === 2 && d <= -15],
  ],
};
const art = load('@demo').actions[1].frames;
const gaps = [-12, -9, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 12];
function rng(seed) {
  let x = seed;
  return (n) => {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0;
    return Math.floor((x / 4294967296) * n);
  };
}
function tasks() {
  return Object.entries(groups).flatMap(([group, list], i) =>
    list.map(([lengths, request, want, mode], j) => ({
      id: group + '-' + (j + 1),
      group,
      lengths,
      request,
      want,
      mode,
      seed: 72401 + 179 * i + 17 * j,
    }))
  );
}
function fixture(task) {
  const next = rng(task.seed);
  const truth = [],
    base = { x: 48, y: 104 };
  const actions = task.lengths.map((length, i) => {
    const frames = [];
    for (let j = 0; j < length; j++) {
      const src = art[j % 8];
      const d = gaps[next(gaps.length)];
      const kind =
        task.mode ||
        (j % 8 === 3 ? 'air' : ['manual', 'unknown', 'edge', 'dust', 'blank'][next(17)] || 'normal');
      const goal = base.y - d;
      const w = 96,
        h = kind === 'edge' ? goal : 128;
      const data = Buffer.alloc(w * h * 4);
      // The source fox's known sole is at row boundary 86 (81 in the airborne pose).
      const dy = goal - (j % 8 === 3 ? 81 : 86);
      if (kind !== 'blank') blit(src.data, w, 0, 0, data, w, 0, dy, w, Math.min(src.h, h - dy));
      if (kind === 'dust') data[((goal + 3) * w + 5) * 4 + 3] = 255;
      const f = frame('f' + String(j + 1).padStart(3, '0') + '.png', w, h, data);
      f.anchor = { ...base };
      f.state = kind === 'air' ? 'air' : kind === 'unknown' ? 'review' : 'ground';
      if (kind === 'manual') {
        f.manual = true;
        f.anchor.x = 51;
      }
      const safe = kind === 'normal' && d !== 0;
      truth.push({
        key: i + 1 + '.' + (j + 1),
        kind,
        safe,
        target: goal,
        edit: safe && task.want(i + 1, j + 1, d),
      });
      frames.push(f);
    }
    return { name: ['Walk', 'Run', 'Dash'][i], source: { type: 'sequence' }, frames };
  });
  const p = P.validate({ format: 'SpriteProof/1', name: task.id, fps: 8, base, actions });
  assert.equal(P.frames(p).length, truth.length);
  return { p, truth };
}
module.exports = { tasks, fixture, rng };
