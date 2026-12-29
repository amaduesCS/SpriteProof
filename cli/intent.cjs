'use strict';
// A deliberately bounded grammar. Parse the whole instruction, including any
// exceptions, or leave it to the planner. Never execute a partial match.
const { validateScope } = require('./scope.cjs');
const words = new Map(
  Object.entries({
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    thirteen: 13,
    fourteen: 14,
    fifteen: 15,
    sixteen: 16,
    seventeen: 17,
    eighteen: 18,
    nineteen: 19,
    twenty: 20,
  })
);
const cnDigit = (s) => '零一二三四五六七八九'.indexOf(s);
function numbers(text) {
  return text
    .replace(/\b[a-z]+\b/g, (s) => words.get(s) ?? s)
    .replace(/[零一二三四五六七八九十两]+/g, (s) => {
      s = s.replaceAll('两', '二');
      if (s.length === 1 && s !== '十') return cnDigit(s);
      const m = /^([一二三四五六七八九]?)十([一二三四五六七八九]?)$/.exec(s);
      return m ? (m[1] ? cnDigit(m[1]) : 1) * 10 + (m[2] ? cnDigit(m[2]) : 0) : s;
    });
}
const norm = (s) => s.normalize('NFKC').toLowerCase().trim();
const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const veto =
  /只读|仅检查|仅预览|只做预览|只做检查|暂时不要|只(?:看|查|检查|允许检查|预览|列出)|不授权|未授权|暂停|撤回|作废|保持原样|不要动|别(?:调整|处理|对齐|修改|修正)|取消|不要(?:修改|移动|调整|对齐|修正)|^先别|暂不|不许|等我确认|\b(?:read[ -]?only|cancel|withdraw|leave (?:everything|all anchors) alone|keep (?:each|every|all) (?:pivot|anchor)s? (?:fixed|untouched|unchanged)|audit only|no (?:edits?|changes?|fixes)(?! to (?:manual|keyframed) (?:pivots?|anchors?))|do not (?:edit|change|adjust|align|modify)|don't (?:edit|change|adjust|align|modify)|without changing|preview only)\b/;
const unsupported =
  /相机|镜头|帧率|改色|换色|颜色|围巾|横向|水平坐标|左右移动|导出|删除|旋转|缩放|翻转|\b(?:camera|frame rate|fps|recolou?r|export|erase|rotate|remove|flip|horizontal|resize|opacity|x[- ]axis)\b/;
const periodic =
  /奇数|偶数|双数|单数|倍数|每\s*\d+\s*帧|\b(?:odd|even(?!-length)|divisible by|every (?:other|second|third|fourth|fifth))\b/;
const actionVerb =
  /修复|修正|校正|调平|对齐|调整|仅修|只修|全修|只改|修好|处理|修理|^修|\b(?:fix|correct|align|realign|adjust)\b/;
const abstain = (reason) => ({ route: 'review', reason, filter: { include: [], exclude: [] } });

// Replace entire names before reading any numbers. A suffix like "_12" is
// part of an action name. Prefer a longer name over its prefix.
function tokenize(p, input) {
  if (/[§{}\x00-\x08\x0e-\x1f]/.test(input)) return null;
  const lookup = new Map(p.actions.map((a, i) => [norm(a.name), i + 1]));
  if (lookup.size !== p.actions.length) return null;
  const keys = [...lookup.keys()].sort((a, b) => b.length - a.length);
  if (keys.some((k) => /^(?:all|only|fix|correct|every|align|frames?|clip|全部|所有|修正|对齐|\d+)$/.test(k)))
    return null;
  const rx = new RegExp(
    keys
      .map(
        (k) =>
          (/^[a-z0-9_]/.test(k) ? '(?<![a-z0-9_])' : '') +
          literal(k) +
          (/[a-z0-9_]$/.test(k) ? '(?![a-z0-9_])' : '')
      )
      .join('|'),
    'gu'
  );
  return numbers(input.replace(rx, (name) => ' §' + lookup.get(name) + '§ '))
    .replace(/[–—~～]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

// Extract a single comparison on the absolute gap. Signed direction remains
// independent, so "sink at least 2" is gap <= -2.
function magnitude(s, r) {
  let matches = 0;
  s = s.replace(
    /(\d+)\s*(?:像素|px)\s*(以内|及以下|或以下|以上|及以上|或以上)/g,
    (_, v, q) => (q.endsWith('上') ? '至少' : '至多') + v + '像素'
  );
  s = s.replace(
    /\b(\d+)\s*(?:px|pixels?) (or more|or less|or fewer|and above|and under)\b/g,
    (_, v, q) => (q === 'or more' || q === 'and above' ? 'at least ' : 'at most ') + v + 'px'
  );
  s = s.replace(/\bbetween (\d+) and (\d+) (px|pixels?\b)/g, '$1 to $2 $3');
  const range = /(\d+)\s*(?:至|到|-|to|through)\s*(\d+)\s*(?:px|pixels?\b|像素)/g;
  const bounds =
    /(不超过|不大于|至多|最多|不低于|不少于|至少|超过|大于|小于|低于|恰好|等于|>=|<=|≥|≤|>|<|=|at least|at most|no more than|more than|greater than|over|less than|under|below|exactly)\s*(\d+)\s*(?:px|pixels?\b|像素)/g;
  // The first endpoint cannot be a frame range or part of a signed number.
  s = s.replace(range, (_, a, b) => {
    matches++;
    r.min = +a;
    r.max = +b;
    return ' ';
  });
  s = s.replace(bounds, (_, op, n) => {
    matches++;
    n = Number(n);
    if (['不低于', '不少于', '至少', '>=', '≥', 'at least'].includes(op)) r.min = n;
    else if (['超过', '大于', '>', 'more than', 'greater than', 'over'].includes(op)) r.min = n + 1;
    else if (['小于', '低于', '<', 'less than', 'under', 'below'].includes(op)) r.max = n - 1;
    else if (['=', '恰好', '等于', 'exactly'].includes(op)) r.min = r.max = n;
    else r.max = n;
    return ' ';
  });
  if (matches > 1) return null;
  return s;
}

function clause(text, lengths, inherited) {
  let s = text.trim(),
    r = {},
    start = null,
    stop = null,
    last = null,
    nth = null,
    step = 1,
    residue = 0;
  let indices = [],
    parts = 0;
  s = s.replace(/§(\d+)§/g, (_, n) => {
    indices.push(+n);
    return ' NAME ';
  });
  if (indices.length > 1 && !/^[^N]*NAME(?:\s*(?:和|及|、|与|and|,\s*(?:and\s+)?)\s*NAME)+[^N]*$/.test(s))
    return null;
  if (new Set(indices).size !== indices.length) return null;
  const explicitAll =
    /所有动作|全部动作|每个动作|每段|各动作|\b(?:all|every|each) (?:actions?|clips?|animations?)\b/.test(s);
  if (explicitAll && indices.length) return null;
  s = s.replace(/第\s*(\d+)\s*个动作|\b(?:action|clip)\s*#?(\d+)\b/g, (_, a, b) => {
    if (indices.length || explicitAll) indices.push(0);
    indices.push(+(a || b));
    return ' ';
  });
  s = s.replace(/\b(first|second|third|last|final) (?:action|animation|clip)\b|最后1个动作/g, (_, word) => {
    if (indices.length || explicitAll) indices.push(0);
    indices.push({ first: 1, second: 2, third: 3 }[word] || lengths.length);
    return ' NAME ';
  });
  if (indices.includes(0) && indices.length > 1) return null;
  if (indices.some((i) => !lengths[i - 1])) throw new RangeError('action');
  if (!indices.length) indices = (!explicitAll && inherited) || lengths.map((_, i) => i + 1);
  const hasName = s.includes('NAME');
  s = s.replace(/NAME(?:\s*(?:和|及|、|与|and|,\s*(?:and\s+)?)\s*NAME)*/g, ' ');
  s = magnitude(s, r);
  if (s === null) return null;
  let dirCount = 0;
  s = s.replace(
    /悬空|浮空|上浮|漂浮|正偏差|下沉|穿地|负偏差|\b(?:floating|positive|sinking|negative|sunken|penetration)\b/g,
    (word) => {
      dirCount++;
      r.dir = /悬空|浮空|上浮|漂浮|正偏差|floating|positive/.test(word) ? 'float' : 'sink';
      return ' ';
    }
  );
  if (dirCount > 1) return null;
  let periodicCount = 0;
  s = s.replace(/奇数|偶数|双数|单数|\b(?:odd|even)\b/g, (v) => {
    step = 2;
    residue = /奇数|单数|odd/.test(v) ? 1 : 0;
    periodicCount++;
    return ' ';
  });
  s = s.replace(/(?:帧号是?\s*(\d+)\s*的倍数|\b(?:frame numbers )?divisible by (\d+)\b)/g, (_, a, b) => {
    step = +(a || b);
    periodicCount++;
    return ' ';
  });
  s = s.replace(/从第\s*(\d+)\s*帧起[, ]*每\s*(\d+)\s*帧(?:对齐)?(?:1次)?/g, (_, n, k) => {
    start = +n;
    step = +k;
    residue = start % step;
    periodicCount++;
    parts++;
    return ' ';
  });
  s = s.replace(/every (second|third|fourth|fifth) frame(?: starting at frame (\d+))?/g, (_, v, n) => {
    step = ['', '', 'second', 'third', 'fourth', 'fifth'].indexOf(v);
    if (n) {
      start = +n;
      residue = start % step;
      parts++;
    }
    periodicCount++;
    return ' ';
  });
  if (periodicCount > 1 || step < 1 || step > 240) return null;
  s = s.replace(/\b(first|last|final) (\d+)\b(?!\s*(?:px|pixel|frame|action|clip))/g, '$1 $2 frames');
  const take = (rx, set) => {
    s = s.replace(rx, (...v) => {
      parts++;
      set(...v);
      return ' ';
    });
  };
  take(/(?:倒数第\s*(\d+)\s*帧|\b(?:final|last) frame\b)/g, (_, v) => (nth = +(v || 1)));
  take(/(?:前|开头的?|最初|\bfirst )\s*(\d+)\s*(?:帧|格|frames?\b)/g, (_, v) => (stop = +v));
  take(/(?:最后|末尾|收尾的?|\b(?:last|final) )\s*(\d+)\s*(?:帧|格|frames?\b)/g, (_, v) => (last = +v));
  take(
    /(?:第\s*|\bframes?\s+)?(\d+)\s*(?:帧\s*)?(?:至|到|through|to|-)\s*(?:第\s*|frame\s+)?(\d+)\s*帧?/g,
    (_, a, b) => {
      start = +a;
      stop = +b;
    }
  );
  take(/(?:从)?第\s*(\d+)\s*帧(?:开始|起)/g, (_, a) => (start = +a));
  take(/(?:第\s*(\d+)\s*帧|\bframe (\d+)\b)/g, (_, a, b) => (start = stop = +(a || b)));
  if (parts > 1) return null;
  const hasSelector =
    parts ||
    dirCount ||
    periodicCount ||
    hasName ||
    indices.length < lengths.length ||
    explicitAll ||
    'min' in r ||
    'max' in r ||
    /全部|所有|\ball\b/.test(s);
  s = s
    .replace(
      /(?:请|只需要|只要|只|仅限|仅|把|将|所有动作|全部动作|每个动作|每段|各动作|全部|所有|各自|整个|中|里|的|部分|帧号|帧|脚底|接地|落点|偏差|落差|误差|绝对值|绝对|高度|深度|位置|动作|安全|可以|修理|处理|修复|修正|校正|调平|对齐|调整|修好|全修|修|改|1次)/g,
      ' '
    )
    .replace(
      /\b(?:please|only|just|its|their|fix|adjust|align|realign|correct|the|of|in|for|all|every|each|across|clips?|actions?|animations?|frames?|ground|feet|gaps?|offsets?|absolute|eligible|inclusive|magnitude|with|during|from|a)\b/g,
      ' '
    );
  if (!hasSelector || s.trim().length) return null;
  const result = [];
  for (const action of indices) {
    const n = lengths[action - 1];
    if (last === 0 || nth === 0) throw new RangeError('frames');
    const lo = nth !== null ? n - nth + 1 : last !== null ? n - last + 1 : (start ?? 1);
    const hi = nth !== null ? lo : (stop ?? n);
    if (lo < 1 || hi < lo || hi > n) throw new RangeError('frames');
    if (step === 1)
      result.push({ action, ...r, ...(lo === 1 ? {} : { from: lo }), ...(hi === n ? {} : { to: hi }) });
    else
      for (let i = lo; i <= hi; i++) if (i % step === residue) result.push({ action, ...r, from: i, to: i });
  }
  return result;
}

function resolve(p, request) {
  const text = norm(request);
  if (veto.test(text) || unsupported.test(text)) return abstain('read_only_or_unsupported');
  let input = tokenize(p, text);
  if (!input) return null;
  if (/(?:^|[,;])\s*(?:不改|不要动|先别动|禁用|勿改|do not touch)\s*[.!。！]*$/.test(input))
    return abstain('read_only');
  // Disallow the most common unknown clip selectors instead of broadening to '*'.
  if (
    /(?:不存在的|未找到的)(?:动作|动画)|\b(?:unknown|missing) (?:clip|animation|action)\b/.test(input) ||
    /\b(?:action|clip|animation) (?:called|named) [a-z0-9_]/.test(input)
  )
    return abstain('unknown_action');
  input = input
    .replace(/[.。!！]+$/, '')
    .replace(/[,;]\s*(?:含头尾|含首尾|其他(?:都)?(?:保留|不动|别动)|其余不动|其他帧保持原样)$/, '');
  const lengths = p.actions.map((a) => a.frames.length);
  const parts = input
    .replace(/[.。!！]+$/, '')
    .split(/\s*[,;，。]?\s*(?:排除|跳过|保留|\b(?:except|but skip|excluding)\b)\s*/);
  if (parts.length > 2 || !actionVerb.test(parts[0]))
    return periodic.test(input) ? abstain('unsupported_cadence') : null;
  try {
    let include = clause(parts[0], lengths);
    // Independent explicitly named clauses may use different filters. Avoid
    // guessing whether the second condition inherits the first one's subject.
    if (!include && parts.length === 1) {
      const items = parts[0].split(/\s*(?:[,;]|以及|和|\b(?:and|plus)\b)\s*/);
      if (items.length > 1 && items.every((x) => /§\d+§/.test(x))) {
        const rules = items.map((x) => clause(x, lengths));
        // A trailing bare name could inherit the previous condition. Only
        // combine separately scoped clauses when every one is explicit.
        if (
          rules.every(Boolean) &&
          items.every((x) => {
            const rest = x.replace(/§\d+§/g, '').trim();
            return (
              actionVerb.test(rest) ||
              /\d|修|下沉|悬空|穿地|漂浮|全段|全部|偏差|\b(?:all|first|last|negative|positive|sinking|floating|odd|even)\b/.test(
                rest
              )
            );
          })
        )
          include = rules.flat();
      }
    }
    const exclude =
      parts.length === 2
        ? clause(parts[1], lengths, include?.length ? [...new Set(include.map((r) => r.action))] : null)
        : [];
    if (!include || !exclude) return periodic.test(input) ? abstain('unsupported_cadence') : null;
    if (parts.length === 2 && exclude.some((rule) => !include.some((i) => i.action === rule.action)))
      return abstain('disjoint_exception');
    const filter = validateScope(p, { include, exclude });
    return { route: 'local', filter };
  } catch (e) {
    if (e instanceof RangeError || e.code === 'SCOPE') return abstain('invalid_scope');
    throw e;
  }
}

// Accept one complete JSON code fence with optional explanation. Do not guess
// between competing objects, accept truncated text, or strip arbitrary markup.
function readFilter(p, reply) {
  const { interpret } = require('./scope.cjs');
  try {
    return { filter: interpret(p, reply), route: 'model' };
  } catch (e) {
    if (e.code !== 'MODEL_JSON' || !reply.text || reply.text.length > 32768) throw e;
    const m = /^[^{}`]*```json[ \t]*\r?\n([^`]+)\r?\n```[^{}`]*$/i.exec(reply.text.trim());
    if (!m) throw e;
    return { filter: interpret(p, { ...reply, text: m[1] }), route: 'fenced' };
  }
}
module.exports = { resolve, readFilter, tokenize, norm };
