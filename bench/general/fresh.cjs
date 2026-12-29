'use strict';
// New evaluation set specified after freezing the planner. Templates do not
// share names, lengths or wording with the development set. No application code.
const stop = () => false,
  any = () => true;
const sets = {
  solo: [
    ['给这段动画修一修接地，整段都算。', any],
    ['Ground the whole cycle, please. No change to keyframed pivots.', any],
    ['对齐 {a} 最后 23 帧', (a, i, d, n) => i > n - 23],
    ['Align the first 35 frames of {a}', (a, i) => i <= 35],
    ['开头 14 帧是循环参考，从第 15 帧往后全部修正。', (a, i) => i >= 15],
    ['Fix {a} frames 21 to 65 except frames 29 to 41', (a, i) => i >= 21 && i <= 65 && (i < 29 || i > 41)],
    ['只处理 {a} 第 10 到 44 帧中下沉的部分。', (a, i, d) => i >= 10 && i <= 44 && d < 0],
    [
      'Stop the floating only in the second half of this even-length animation.',
      (a, i, d, n) => i > n / 2 && d > 0,
    ],
    ['修整段但跳过前 5 帧，后 9 帧也不要改。', (a, i, d, n) => i > 5 && i <= n - 9],
    ['Only fix {a} between frames 7 and 43, including both endpoints.', (a, i) => i >= 7 && i <= 43],
    ['处理第三十帧到第五十帧的脚底偏差', (a, i) => i >= 30 && i <= 50],
    [
      'Please fix frames 32-67 of {a} with absolute gaps of 3 px or more.',
      (a, i, d) => i >= 32 && i <= 67 && Math.abs(d) >= 3,
    ],
  ],
  twins: [
    ['请只对齐 {a}，别顺手把 {b} 也改了。', (a) => a === 1],
    ['Realign {b} only.', (a) => a === 2],
    ['修复 {a} 从第 8 帧开始的下沉', (a, i, d) => a === 1 && i >= 8 && d < 0],
    ['I want the floating poses corrected in {b} alone.', (a, i, d) => a === 2 && d > 0],
    ['对齐 {b} 末尾 12 帧，保留第 27 帧', (a, i, d, n) => a === 2 && i > n - 12 && i !== 27],
    ['Fix the last 13 frames of each action.', (a, i, d, n) => i > n - 13],
    ['先把 {a} 的落点全部对齐。另一段先留着给美术看。', (a) => a === 1],
    ['Fix {a} except its last fourteen frames.', (a, i, d, n) => a === 1 && i <= n - 14],
    ['只修两个动作的最后十六帧，范围分别计算。', (a, i, d, n) => i > n - 16],
    ['Fix the first 8 frames of {a} and the first 15 frames of {b}', (a, i) => (a === 1 ? i <= 8 : i <= 15)],
    ['{b} 所有正偏差都修，{a} 所有负偏差都修。', (a, i, d) => (a === 1 ? d < 0 : d > 0)],
    ['Fix {a} and {b} except their final frame.', (a, i, d, n) => i !== n],
  ],
  limits: [
    ['仅修正所有动作的下沉至少 7px 的帧', (a, i, d) => d <= -7],
    ['Only correct floats strictly higher than 8 pixels.', (a, i, d) => d > 8],
    ['修复所有动作里绝对偏差小于 3 像素的帧', (a, i, d) => Math.abs(d) < 3],
    ['Correct absolute offsets of exactly 6 px for every action.', (a, i, d) => Math.abs(d) === 6],
    ['高出 4px 就要修，5px 以上也要修，陷下去的忽略。', (a, i, d) => d >= 4],
    ['Align sinking offsets of at most 7 pixels across all clips.', (a, i, d) => d < 0 && d >= -7],
    ['只对齐 {c} 漂浮 3 到 11 像素的帧', (a, i, d) => a === 3 && d >= 3 && d <= 11],
    [
      'For {d}, fix the above-ground errors from 1 through 5 pixels. Do not touch other actions.',
      (a, i, d) => a === 4 && d > 0 && d <= 5,
    ],
    ['每段偏差恰好 2 个像素的都保留，其他位置校正。', (a, i, d) => Math.abs(d) !== 2],
    ['Align only {b} negative gaps greater than 4 px in magnitude.', (a, i, d) => a === 2 && d < -4],
    ['校正 {a} 和 {d} 的绝对偏差 ≥ 6 px 的帧', (a, i, d) => (a === 1 || a === 4) && Math.abs(d) >= 6],
    [
      'For every clip ignore gaps from −3 to +3 inclusive. Fix both tails outside that band.',
      (a, i, d) => Math.abs(d) > 3,
    ],
  ],
  multi: [
    [
      '把 {d} 悬空的修好，{b} 的下沉也修好。其他别改。',
      (a, i, d) => (a === 4 && d > 0) || (a === 2 && d < 0),
    ],
    ['Fix {a} and {d} only.', (a) => a === 1 || a === 4],
    ['修复第 4 个动作的脚底偏差', (a) => a === 4],
    ['Only adjust the last animation.', (a) => a === 5],
    ['对齐 {a} 的前 6 帧和 {e} 的最后 9 帧', (a, i, d, n) => (a === 1 && i <= 6) || (a === 5 && i > n - 9)],
    [
      'Fix the last 10 frames of {d} and the first 9 frames of {b}',
      (a, i, d, n) => (a === 4 && i > n - 10) || (a === 2 && i <= 9),
    ],
    ['请把第 2、4 个动作全段对齐。', (a) => a === 2 || a === 4],
    ['Fix the sinking frames in {d}, {a} and {c}.', (a, i, d) => [1, 3, 4].includes(a) && d < 0],
    ['全部动作都修复，排除 {c} 第 1 到第 17 帧', (a, i) => a !== 3 || i > 17],
    ['Correct the first 5 frames of each clip except {d}.', (a, i) => a !== 4 && i <= 5],
    [
      '只动 {e} 的前十帧，{c} 的后十帧，{b} 全段。',
      (a, i, d, n) => (a === 5 && i <= 10) || (a === 3 && i > n - 10) || a === 2,
    ],
    [
      'Correct all positive gaps in clips two and five, and all negative gaps in clip three.',
      (a, i, d) => ((a === 2 || a === 5) && d > 0) || (a === 3 && d < 0),
    ],
  ],
  hold: [
    ['只看 {c} 的预览，先不要替换任何图片或锚点。', stop],
    ['Just give me the offset numbers. This is a read-only request.', stop],
    ['上一版想全部调平，现在撤回。保持原样。', stop],
    ['No changes please. What is going on with the last clip?', stop],
    ['只修复一个不存在的动作 Missing_Alt。', stop],
    ['Please align the animation named Unavailable_Run.', stop],
    ['先不要修改任何帧，我只想知道有几张是腾空。', stop],
    ['Export the current project unchanged.', stop],
    ['别调整脚底，我想改帧率。', stop],
    ['Move the camera left. Keep every anchor fixed.', stop],
    ['只调绝对偏差超过 25 像素的帧。', (a, i, d) => Math.abs(d) > 25],
    ['Only fix offsets at least 32 pixels in magnitude.', (a, i, d) => Math.abs(d) >= 32],
  ],
  cadence: [
    ['仅修 {b} 的奇数帧', (a, i) => a === 2 && i % 2 === 1],
    ['Align the even frames of {b}', (a, i) => a === 2 && i % 2 === 0],
    ['对齐 {a} 前 24 帧中的奇数帧', (a, i) => a === 1 && i <= 24 && i % 2 === 1],
    ['Fix odd floating frames of {a}', (a, i, d) => a === 1 && i % 2 === 1 && d > 0],
    ['只修正所有动作中帧号是 4 的倍数的帧', (a, i) => i % 4 === 0],
    ['Fix frame numbers divisible by 3 in {b}', (a, i) => a === 2 && i % 3 === 0],
    ['从第 1 帧起每 3 帧对齐一次，所有动作分别算。', (a, i) => (i - 1) % 3 === 0],
    ['Fix every fourth frame starting at frame 3 in {a}', (a, i) => a === 1 && (i - 3) % 4 === 0],
    ['只修正所有动作偶数帧里下沉的那些。', (a, i, d) => i % 2 === 0 && d < 0],
    ['Only realign every other frame of {b}, beginning with the first.', (a, i) => a === 2 && i % 2 === 1],
    ['请把 {b} 的第 10 到 29 帧中所有双数帧调平', (a, i) => a === 2 && i >= 10 && i <= 29 && i % 2 === 0],
    [
      'Correct odd frames in each animation except frames 4 through 11.',
      (a, i) => i % 2 === 1 && (i < 4 || i > 11),
    ],
  ],
};
const names = [
  ['Slide v02'],
  ['商人待机'],
  ['A1 (main)'],
  ['STRIDE.12'],
  ['spin_off'],
  ['cast', 'cast_long'],
  ['握剑', '握剑跑'],
  ['Pace A', 'Pace A2'],
  ['North-2', 'North-21'],
  ['dodge', 'dodgeBack'],
];
function fresh() {
  return Object.entries(sets).flatMap(([group, items], g) =>
    items.map(([text, want], i) => {
      const key = 500 + 12 * g + i;
      const n = [1, 2, 4, 5, 4, 2][g];
      const labels =
        n < 3
          ? names[((i + g) % 5) + (n - 1) * 5]
          : Array.from({ length: n }, (_, j) => ['break_', '行走_', 'HOP ', 'drift.'][i % 4] + (j + 1) + 'x');
      const lengths = labels.map((_, j) =>
        n === 1 ? 72 + 2 * (i % 6) : n === 2 ? 34 + ((i * 3 + 5 * j) % 17) : 19 + ((i * 2 + 5 * j) % 13)
      );
      const request = text.replace(/\{([a-e])\}/g, (_, k) => labels['abcde'.indexOf(k)]);
      return {
        id: 'fresh-' + group + '-' + (i + 1),
        group,
        key,
        labels,
        lengths,
        request,
        language: i % 2 ? 'en' : 'zh',
        want,
      };
    })
  );
}
module.exports = { fresh };
