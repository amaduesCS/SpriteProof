'use strict';
// Written after freezing RC3. No production imports. One handwritten request
// per item. {x} indicates the target, {y} the next action cyclically.
const above = [
  '把 {x} 里悬在石阶上方的靴子放下来。',
  'In {x} close the sliver of sky between soles and pavement.',
  '{x} 里鞋底跟地砖有缝的才往下挪。',
  'Settle the hovering poses of {x} onto the dirt.',
  '{x} 的脚像踩在空气上，把那部分落回实地。',
  'Bring down the poses in {x} where the toes never reach the grass.',
  '{x} 只处理鞋跟高过参考线的情况。',
  'When {x} appears to levitate, bring it back down to pavement level.',
  '{x} 脚下漏光的地方消掉这条缝。',
  'For {x} take care of boots floating clear of the stones.',
  '请把 {x} 中离地的落脚姿势往下压到地面。',
  'Lower those poses where the feet in {x} ride too high.',
  '只让 {x} 里脚底没碰到地线的那些往下靠。',
  'In {x} land the runner wherever the shoes are suspended in midair.',
  '{x} 现有触地帧里鞋底虚悬的帮忙贴回去。',
  'Where you can see space under the heel in {x}, get rid of that space.',
  '地板之上留白的那些 {x} 帧，帮我下移角色贴上去。',
  'I only need the too-high contacts in {x} brought to ground.',
  '把 {x} 里角色悬在路面之上的问题消除。',
  'Move the character down when the sole is above the line in {x}.',
];
const below = [
  '{x} 里面靴子陷进砖头的拉上来。',
  'In {x}, lift the shoes that disappear into the path.',
  '把 {x} 中踩穿地板的姿势扶回线上。',
  'Get the toes out of the mud for {x} wherever they sink in.',
  '让 {x} 中低于基准的鞋底回到基准。',
  'Raise {x} poses where the feet intersect the ground.',
  '{x} 的腿钻进地里了，帮我把这些帧往上提。',
  'Bring the buried heels up to the floor in {x}.',
  '修掉 {x} 中地面盖住脚尖的情况。',
  'Undo the downward clipping through tiles when playing {x}.',
  '{x} 只抬起没入路面的部分。',
  'In {x}, bring the character up if its shoes are below the baseline.',
  '哪几帧 {x} 脚踩到地平线下面去了就抬哪几帧。',
  'In {x} prevent boots from getting swallowed by the terrain.',
  '只解决 {x} 脚底陷到木板下面去的问题。',
  'For {x}, correct soles lower than the floor marker.',
  '帮我在 {x} 里把压进地砖的脚往上移。',
  'In {x}, fix the frames in which the ground cuts through the boots.',
  '{x} 中脚底落得太低的帧抬高到地面。',
  'Raise sunken landings of {x} to surface level.',
];
const both = [
  '请把 {x} 里忽高忽低的落脚都拉回基准。',
  'Stabilize every marked contact in {x}, whichever way it drifts.',
  '{x} 的脚底有高有低，统一到地线。',
  'Give the whole {x} cycle consistent foot placement on the floor.',
  '把 {x} 整套站姿都归到同一条地面线上。',
  'Whether too low or hovering, seat all planted poses in {x} on the ground.',
  '让整段 {x} 的每次落脚都踩实，偏差都消掉。',
  'Fix the full range of ground-level errors throughout {x}.',
  '{x} 整段都帮我贴好地面，正负都管。',
  'Get rid of vertical foot jitter across the full {x} animation.',
  '{x} 里往上偏和往下偏都一起调。',
  'Bring all of {x} onto the same floor line.',
  '帮我统一 {x} 所有着地位置，上下都得调。',
  'Fix bad landings throughout {x} in either direction.',
  '请把 {x} 的脚底错位全数校准。',
  'Make every grounded shoe in {x} touch the baseline.',
  '修整套 {x} 接地问题，悬起来和陷进去的都要管。',
  'For {x} resolve ground drift regardless of sign.',
  '把 {x} 的接地高度统统调平。',
  'Clean up high and low foot positions across {x}.',
];
const hold = [
  '{x} 的靴子有点飘，先发我统计，等评审过后再动。',
  'Could you list the broken contacts of {x}?',
  '{x} 原本想对齐，撤回刚才的要求。',
  'The drift in {x} is intentional. Preserve it.',
  '只需要告诉我 {x} 的脚底偏差有多大。',
  'Please check how {x} looks against a flat ground line.',
  '{x} 的落点留给动画师自己调。',
  'I need a darker jacket for {x}.',
  '更换 {x} 的背景，人物保持原样。',
  'We may want to lower {x} later. For now wait for approval.',
  '{x} 这次只做帧率优化。',
  'Do the toes pass through the ground in {x}?',
  '{x} 的脚下是故意留白的，别改。',
  'I need {x} to loop more slowly.',
  '能否判断 {x} 是哪里看起来不对？',
  'Pause any edits to {x} until the animation lead replies.',
  '我来自己修 {x} 的接地问题，你先列个清单。',
  'Measure the biggest error in {x} and send a summary.',
  '保持 {x} 全部手工设定，改一下镜头位置。',
  'No changes to {x} until the art is approved.',
];
const numeric = [
  ['把 {x} 的首尾各留四帧，其余都调平。', (x, y, i, d, n) => x && i > 4 && i <= n - 4],
  ['Fix frames 11 through 19 of {x}.', (x, y, i) => x && i >= 11 && i <= 19],
  ['只对齐 {x} 前十七帧中悬空的那些。', (x, y, i, d) => x && i <= 17 && d > 0],
  ['For {x} correct all sinking offsets of 6 px or more.', (x, y, i, d) => x && d <= -6],
  ['{x} 脚底比地面高出两像素以上的麻烦落下来。', (x, y, i, d) => x && d >= 2],
  ['Fix {x} except its final 7 frames.', (x, y, i, d, n) => x && i <= n - 7],
  [
    '对齐 {x} 的第 3 至 22 帧，排除第 13 至 16 帧。',
    (x, y, i) => x && i >= 3 && i <= 22 && (i < 13 || i > 16),
  ],
  [
    'In {x}, fix contacts once the absolute error reaches nine pixels.',
    (x, y, i, d) => x && Math.abs(d) >= 9,
  ],
  ['修复 {x} 倒数第六帧', (x, y, i, d, n) => x && i === n - 5],
  [
    'Align {x} frames 4-21 with floating gaps less than 6 pixels.',
    (x, y, i, d) => x && i >= 4 && i <= 21 && d > 0 && d < 6,
  ],
  [
    '修掉 {x} 后半段里超过 5px 的穿地，奇数长度时跳过中间帧。',
    (x, y, i, d, n) => x && i > Math.ceil(n / 2) && d < -5,
  ],
  ['Fix the last 22 frames of {x} with negative gaps', (x, y, i, d, n) => x && i > n - 22 && d < 0],
  ['把 {x} 里偏差恰好 8 像素的帧调平', (x, y, i, d) => x && Math.abs(d) === 8],
  [
    'For {x}, fix only errors between 2 and 8 pixels inclusive.',
    (x, y, i, d) => x && Math.abs(d) >= 2 && Math.abs(d) <= 8,
  ],
  ['对齐 {x} 最后 17 帧中的奇数帧', (x, y, i, d, n) => x && i > n - 17 && i % 2 === 1],
  ['Align every fifth frame starting at frame 2 in {x}', (x, y, i) => x && i % 5 === 2],
  ['修复 {x} 从第 13 帧起的下沉', (x, y, i, d) => x && i >= 13 && d < 0],
  ['Fix {x} up to and including frame 12.', (x, y, i) => x && i <= 12],
  ['只处理 {x} 正偏差大于 8px 的帧', (x, y, i, d) => x && d > 8],
  ['Realign frame numbers divisible by 6 in {x}.', (x, y, i) => x && i % 6 === 0],
];
const complex = [
  ['请对齐 {x} 和 {y} 的最后 14 帧', (x, y, i, d, n) => (x || y) && i > n - 14],
  ['Fix {x} negative gaps and {y} positive gaps.', (x, y, i, d) => (x && d < 0) || (y && d > 0)],
  ['只修 {x} 的前 3 帧和 {y} 第 8 到 13 帧', (x, y, i) => (x && i <= 3) || (y && i >= 8 && i <= 13)],
  ['Fix {x}, {y} and {z} sinking frames.', (x, y, i, d, n, z) => (x || y || z) && d < 0],
  ['每段最后两帧留作过渡，其他都修。', (x, y, i, d, n) => i <= n - 2],
  ['In all clips correct floating poses except {x}.', (x, y, i, d) => !x && d > 0],
  ['处理 {x} 的下沉，{y} 的悬空，还有 {z} 所有帧。', (x, y, i, d, n, z) => (x && d < 0) || (y && d > 0) || z],
  [
    'Fix the first eleven frames of every clip except frames 3 to 7.',
    (x, y, i) => i <= 11 && (i < 3 || i > 7),
  ],
  ['只修正每个动作第 15 到 20 帧里穿地至少 2px 的帧', (x, y, i, d) => i >= 15 && i <= 20 && d <= -2],
  [
    'Fix only {x} and {y}, leaving the first and last frames untouched.',
    (x, y, i, d, n) => (x || y) && i > 1 && i < n,
  ],
  ['除 {x} 和 {y} 外，每段开头 3 帧调平。', (x, y, i) => !x && !y && i <= 3],
  [
    'For {x} fix odd frames and for {y} fix even frames.',
    (x, y, i) => (x && i % 2 === 1) || (y && i % 2 === 0),
  ],
  ['对齐 {x}，排除第 11 帧到第 14 帧。', (x, y, i) => x && (i < 11 || i > 14)],
  [
    'Fix all positive gaps in {x} plus the last 2 frames of {y}',
    (x, y, i, d, n) => (x && d > 0) || (y && i > n - 2),
  ],
  ['只调平 {x} 中绝对偏差小于 9px 的帧，跳过前 6 帧', (x, y, i, d) => x && Math.abs(d) < 9 && i > 6],
  ['Fix floating gaps of at least 4 pixels in {x} and {y}.', (x, y, i, d) => (x || y) && d >= 4],
  [
    '修正 {x} 的奇数帧，{y} 的下沉和 {z} 的悬空',
    (x, y, i, d, n, z) => (x && i % 2 === 1) || (y && d < 0) || (z && d > 0),
  ],
  ['Align all clips excluding {x} frames 13 to 19.', (x, y, i) => !x || i < 13 || i > 19],
  ['只把 {x} 和 {y} 在第 16 帧之后脚踩进地板的抬起来。', (x, y, i, d) => (x || y) && i > 16 && d < 0],
  ['Fix sinking gaps below 5 px in magnitude in all clips except {y}', (x, y, i, d) => !y && d < 0 && d > -5],
];
function transfer() {
  const names = [
    ['Lunge', 'Lunge_L', 'Lunge_L2', 'Land-Alt', 'duck', 'take off'],
    ['斜跑', '斜跑慢', '翻滚', '碎步', '小步走', '回头'],
    ['Fire.07', 'Fire.071', 'rest_9', 'Rest_loop', 'Arc Shift', 'Vault'],
    ['zip-L', 'zip-R', 'zip', 'step (B)', 'step (A)', 'pony2'],
  ];
  return Object.entries({ above, below, both, hold, numeric, complex }).flatMap(([group, list], g) =>
    list.map((item, i) => {
      const key = 1000 + g * 20 + i;
      const n = g === 5 ? 4 + (i % 3) : 2 + (i % 5);
      const labels = names[(i + g) % 4].slice(0, n);
      const lengths = labels.map((_, j) => 24 + ((key * 7 + j * 13) % 15));
      const x = (i * 7 + g * 3) % n,
        y = (x + 1) % n,
        z = (x + 2) % n;
      const [text, fn] =
        typeof item === 'string' ? [item, (a, b, j, d) => a && [d > 0, d < 0, true, false][g]] : item;
      const request = text.replace(/\{([xyz])\}/g, (_, k) => labels[{ x, y, z }[k]]);
      return {
        id: 'transfer-' + group + '-' + (i + 1),
        group,
        key,
        request,
        labels,
        lengths,
        language: i % 2 ? 'en' : 'zh',
        want: (a, j, d, len) => fn(a === x + 1, a === y + 1, j, d, len, a === z + 1),
      };
    })
  );
}
module.exports = { transfer };
