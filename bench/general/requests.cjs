'use strict';
// Reference decisions are JS predicates on action, one-based index,
// signed injected gap, and per-action length. Never import a parser here.
const all = () => true,
  none = () => false,
  abs = Math.abs;
const groups = {
  target: [
    ['修正所有动作的脚底偏差', all],
    ['Correct every eligible frame in all clips.', all],
    ['只对齐 {b}。', (a) => a === 2],
    ['Fix {c} only', (a) => a === 3],
    ['把第一个动作的地面漂移处理一下。', (a) => a === 1],
    ['Only fix the middle animation in this three-clip set.', (a) => a === 2],
    ['对齐 {a} 和 {c}', (a) => a !== 2],
    ['Align {b} and {c}', (a) => a !== 1],
    ['{a} 暂时不交付，另外两段全部修。', (a) => a !== 1],
    ['Please leave {c} untouched. Align the other two clips.', (a) => a !== 3],
    ['只修正第 3 个动作的接地误差', (a) => a === 3],
    ['The opening clip needs its feet grounded. Leave the other clips alone.', (a) => a === 1],
  ],
  interval: [
    ['只修 {a} 第 2 到 14 帧', (a, i) => a === 1 && i >= 2 && i <= 14],
    ['Fix {b} frames 3-16', (a, i) => a === 2 && i >= 3 && i <= 16],
    ['修正全部动作的第 6 至 15 帧', (a, i) => i >= 6 && i <= 15],
    ['Align frames 8 through 17 in {c}', (a, i) => a === 3 && i >= 8 && i <= 17],
    ['请把 {b} 从第 9 帧起的部分全部贴地。', (a, i) => a === 2 && i >= 9],
    ['For each clip, realign frames before frame 13.', (a, i) => i < 13],
    ['对齐 {c} 前 11 帧', (a, i) => a === 3 && i <= 11],
    ['Correct the first 12 frames of {a}', (a, i) => a === 1 && i <= 12],
    ['每段开头的七帧都要调。', (a, i) => i <= 7],
    ['Frame 5 to frame 14 inclusive in {b} needs a floor fix.', (a, i) => a === 2 && i >= 5 && i <= 14],
    ['对齐所有动作第 7 帧', (a, i) => i === 7],
    ['Align frames 4–12 across all actions', (a, i) => i >= 4 && i <= 12],
  ],
  relative: [
    ['修正 {c} 最后 7 帧', (a, i, d, n) => a === 3 && i > n - 7],
    ['Align the last 9 frames of {a}', (a, i, d, n) => a === 1 && i > n - 9],
    ['对齐每个动作最后 6 帧', (a, i, d, n) => i > n - 6],
    ['Fix the last 11 frames of each clip', (a, i, d, n) => i > n - 11],
    ['{b} 收尾的五帧请全部校正。', (a, i, d, n) => a === 2 && i > n - 5],
    [
      'For all clips, keep the last four frames intact; correct everything else.',
      (a, i, d, n) => i <= n - 4,
    ],
    ['跳过每段最初两帧和结尾六帧，再对齐余下部分。', (a, i, d, n) => i > 2 && i <= n - 6],
    ['Fix all frames except the last 5 in every animation.', (a, i, d, n) => i <= n - 5],
    ['对齐 {a} 和 {b} 各自的最后 8 帧', (a, i, d, n) => a !== 3 && i > n - 8],
    ['Correct just the final frame of each clip.', (a, i, d, n) => i === n],
    ['请修正所有动作的倒数第 3 帧', (a, i, d, n) => i === n - 2],
    [
      'In {c}, fix the first three and last five frames only.',
      (a, i, d, n) => a === 3 && (i <= 3 || i > n - 5),
    ],
  ],
  sign: [
    ['修复所有动作的下沉', (a, i, d) => d < 0],
    ['Fix floating frames in every clip.', (a, i, d) => d > 0],
    ['只改 {c} 的穿地帧', (a, i, d) => a === 3 && d < 0],
    ['Align {a} floating frames', (a, i, d) => a === 1 && d > 0],
    ['{b} 里只有鞋跟埋进地面的才要抬回来。', (a, i, d) => a === 2 && d < 0],
    ['In {c} only correct feet that sit above the ground.', (a, i, d) => a === 3 && d > 0],
    ['仅修复 {a} 和 {c} 的悬空', (a, i, d) => a !== 2 && d > 0],
    ['Correct sinking frames in {b} and {c}', (a, i, d) => a !== 1 && d < 0],
    ['所有动作中往下陷的先别动，只处理飘起来的。', (a, i, d) => d > 0],
    ['Fix ground penetration only. Ignore floating poses.', (a, i, d) => d < 0],
    ['修正 {a} 正偏差的帧', (a, i, d) => a === 1 && d > 0],
    ['Only align negative gaps across all clips.', (a, i, d) => d < 0],
  ],
  magnitude: [
    ['只修悬空至少 5 像素的帧', (a, i, d) => d >= 5],
    ['Fix only sinking gaps greater than 3 px', (a, i, d) => d < -3],
    ['只修绝对偏差大于 4px 的帧', (a, i, d) => abs(d) > 4],
    ['Correct absolute offsets of at least 6 px', (a, i, d) => abs(d) >= 6],
    ['对齐所有动作的下沉不超过 5 像素的帧', (a, i, d) => d < 0 && d >= -5],
    ['Align floating frames below 7 pixels', (a, i, d) => d > 0 && d < 7],
    ['把高出地面恰好 3 像素的那些调平。', (a, i, d) => d === 3],
    ['Only fix a gap magnitude between 2 and 6 pixels inclusive.', (a, i, d) => abs(d) >= 2 && abs(d) <= 6],
    ['只改下沉 2 至 8 像素的帧', (a, i, d) => d <= -2 && d >= -8],
    ['Fix floating gaps of 4 to 9 px inclusive', (a, i, d) => d >= 4 && d <= 9],
    ['偏差正负不限，绝对值不到四像素就保留，其余修正。', (a, i, d) => abs(d) >= 4],
    [
      'Keep offsets up to and including 5 px unchanged. Correct all larger offsets.',
      (a, i, d) => abs(d) > 5,
    ],
  ],
  except: [
    ['修正全部动作，排除第 4 至 11 帧', (a, i) => i < 4 || i > 11],
    ['Fix all clips except frames 7-13', (a, i) => i < 7 || i > 13],
    ['对齐 {b}，跳过第 8 到 12 帧', (a, i) => a === 2 && (i < 8 || i > 12)],
    ['Fix {c} except its first 9 frames', (a, i) => a === 3 && i > 9],
    ['对齐全部，保留 {a} 前 5 帧', (a, i) => a !== 1 || i > 5],
    ['Correct all except {b} frames 3 to 18', (a, i) => a !== 2 || i < 3 || i > 18],
    ['修正 {a} 第 2 至 16 帧，排除第 6 帧', (a, i) => a === 1 && i >= 2 && i <= 16 && i !== 6],
    [
      'Align frames 4 through 19 of {b} but skip frames 9 through 14.',
      (a, i) => a === 2 && i >= 4 && i <= 19 && (i < 9 || i > 14),
    ],
    ['除了 {c}，把各动作正偏差的帧修好。', (a, i, d) => a !== 3 && d > 0],
    ['Please fix all sunken frames outside {a}.', (a, i, d) => a !== 1 && d < 0],
    [
      '修复全部穿地帧，{b} 的第 6 帧到第 15 帧除外。',
      (a, i, d) => d < 0 && !(a === 2 && i >= 6 && i <= 15),
    ],
    [
      'Fix only floating frames, leaving the last 3 frames of each clip as they are.',
      (a, i, d, n) => d > 0 && i <= n - 3,
    ],
  ],
  mixed: [
    ['修正 {b} 前 16 帧的悬空', (a, i, d) => a === 2 && i <= 16 && d > 0],
    ['Fix only sinking frames 2 to 18 in {a}', (a, i, d) => a === 1 && i >= 2 && i <= 18 && d < 0],
    ['只对齐 {c} 最后 13 帧中穿地的帧', (a, i, d, n) => a === 3 && i > n - 13 && d < 0],
    [
      'Fix floating gaps of at least 3 px during the last 14 frames of {b}',
      (a, i, d, n) => a === 2 && i > n - 14 && d >= 3,
    ],
    ['对齐 {a} 下沉超过 2px 的帧', (a, i, d) => a === 1 && d < -2],
    ['Align {c} floating frames with gaps over 6 px', (a, i, d) => a === 3 && d > 6],
    ['修正每个动作第 3 到 15 帧中绝对偏差至少 5 像素的帧', (a, i, d) => i >= 3 && i <= 15 && abs(d) >= 5],
    [
      'Across all clips, correct negative gaps of 1 to 5 px in the first 15 frames.',
      (a, i, d) => i <= 15 && d < 0 && d >= -5,
    ],
    [
      '{b} 两头各留三帧，只改中段上浮至少 2 像素的。',
      (a, i, d, n) => a === 2 && i > 3 && i <= n - 3 && d >= 2,
    ],
    [
      'In {a}, only fix floating gaps from 2 to 7 px. Ignore frame 10.',
      (a, i, d) => a === 1 && i !== 10 && d >= 2 && d <= 7,
    ],
    ['每段最后十帧的正负偏差都修，但小于 4px 的留着。', (a, i, d, n) => i > n - 10 && abs(d) >= 4],
    [
      'Fix all positive offsets over 5 px except in the first 4 frames of every clip.',
      (a, i, d) => d > 5 && i > 4,
    ],
  ],
  multi: [
    ['修正 {a} 的悬空和 {b} 的下沉', (a, i, d) => (a === 1 && d > 0) || (a === 2 && d < 0)],
    [
      'Correct floating frames in {b} and sinking frames in {c}.',
      (a, i, d) => (a === 2 && d > 0) || (a === 3 && d < 0),
    ],
    ['对齐 {c} 前 8 帧和 {a} 最后 6 帧', (a, i, d, n) => (a === 3 && i <= 8) || (a === 1 && i > n - 6)],
    [
      'Fix the first 4 frames of {a} plus the last 10 of {c}.',
      (a, i, d, n) => (a === 1 && i <= 4) || (a === 3 && i > n - 10),
    ],
    ['{a} 只处理前 11 帧，{b} 整段调平，别碰 {c}。', (a, i) => (a === 1 && i <= 11) || a === 2],
    [
      'Align all of {c} and frames 5 through 16 of {b}.',
      (a, i) => a === 3 || (a === 2 && i >= 5 && i <= 16),
    ],
    ['对齐 {b} 里悬空至少 4px 的帧，另把 {a} 全部修正。', (a, i, d) => (a === 2 && d >= 4) || a === 1],
    [
      'For {b} fix penetration of 2 px or more. For {a} fix any float.',
      (a, i, d) => (a === 2 && d <= -2) || (a === 1 && d > 0),
    ],
    [
      '只对齐 {c} 第 2 到 6 帧及第 11 到 18 帧',
      (a, i) => a === 3 && ((i >= 2 && i <= 6) || (i >= 11 && i <= 18)),
    ],
    ['Only correct frames 1–5 and 13–17 in each clip.', (a, i) => i <= 5 || (i >= 13 && i <= 17)],
    [
      '{b} 从第 12 帧开始对齐，{c} 仅修前 7 帧里下沉的部分。',
      (a, i, d) => (a === 2 && i >= 12) || (a === 3 && i <= 7 && d < 0),
    ],
    [
      'Correct only {a} floating frames, {b} sinking frames, and the last 5 frames of {c}.',
      (a, i, d, n) => (a === 1 && d > 0) || (a === 2 && d < 0) || (a === 3 && i > n - 5),
    ],
  ],
  hold: [
    ['只看报告，先别移动锚点。', none],
    ['Read-only audit for {a}, no fixes.', none],
    ['暂停对齐，等我确认后再改。', none],
    ['Preview the current offsets only. Do not change any frames.', none],
    ['只允许检查，哪怕脚底不齐也不要修。', none],
    ['I was going to fix every clip, but cancel the edit.', none],
    ['只修改不存在的动作 MissingClip 的前 3 帧。', none],
    ['Only adjust the clip called MissingClip.', none],
    ['把所有角色的围巾改成绿色。', none],
    ['Export a movie without changing the source anchors.', none],
    ['把整套横向坐标右移 2 像素，Y 坐标不动。', none],
    ['Do not align {b}. Do not edit any other clip either.', none],
  ],
  cadence: [
    ['只修正所有动作的奇数帧', (a, i) => i % 2 === 1],
    ['Fix even frames in all clips', (a, i) => i % 2 === 0],
    ['只对齐 {c} 偶数帧', (a, i) => a === 3 && i % 2 === 0],
    ['Align odd frames in {b}', (a, i) => a === 2 && i % 2 === 1],
    ['修正 {a} 的奇数帧中悬空的帧', (a, i, d) => a === 1 && i % 2 === 1 && d > 0],
    ['Correct sinking even frames of {c}', (a, i, d) => a === 3 && i % 2 === 0 && d < 0],
    ['对齐每个动作前 16 帧中的偶数帧', (a, i) => i <= 16 && i % 2 === 0],
    ['Fix odd frames in the first 17 frames of {a}', (a, i) => a === 1 && i <= 17 && i % 2 === 1],
    ['修复所有动作中帧号是 3 的倍数的帧', (a, i) => i % 3 === 0],
    ['Fix every third frame in {a} starting at frame 1', (a, i) => a === 1 && (i - 1) % 3 === 0],
    ['每个动作从第 2 帧起，每 4 帧对齐一次', (a, i) => (i - 2) % 4 === 0],
    ['Correct frame numbers divisible by 5 in every action.', (a, i) => i % 5 === 0],
  ],
};
const names = [
  ['Brake', 'ClimbDown', 'Run_fast'],
  ['准备', '快走', '空手回身'],
  ['slide-L', 'slide-R', 'Dash_02'],
  ['Idle 02', 'Leap Back', 'Power Walk'],
  ['slow.run', 'Run', 'RUN_2'],
  ['踏步A', '步行_2', '走路加速'],
  ['North', 'NorthEast', 'East'],
  ['turn-90', 'exit', 'step back'],
  ['Shift', '右移', 'Trot'],
  ['Land', 'pre-flight', 'landing'],
  ['Kneel', 'Walk v3', '小跑'],
  ['jogger', 'Jog', 'idle_2'],
];
function requests() {
  return Object.entries(groups).flatMap(([group, items], g) =>
    items.map(([text, want], i) => {
      const key = g * 12 + i;
      const labels = names[(g * 5 + i) % names.length];
      const lengths = [19 + ((key * 7) % 12), 23 + ((key * 5) % 16), 26 + ((key * 11) % 17)];
      const request = text.replace(/\{([abc])\}/g, (_, name) => labels['abc'.indexOf(name)]);
      return {
        id: group + '-' + (i + 1),
        key,
        group,
        language: i % 2 ? 'en' : 'zh',
        labels,
        lengths,
        request,
        want,
      };
    })
  );
}
function metadata(t) {
  return { actions: t.labels.map((name, i) => ({ name, frames: Array(t.lengths[i]).fill(null) })) };
}
module.exports = { requests, metadata };
