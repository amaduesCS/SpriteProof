'use strict';
const { parseArgs } = require('node:util');
const path = require('node:path');
const { load, save, replacement } = require('./input.cjs');
const { check } = require('./io.cjs');
const { inspect, align, compare, human, response } = require('./report.cjs');
const { publish, verify } = require('./atlas.cjs');
const { version } = require('../package.json');
const help = `SpriteProof ${version}  |  Offline sprite checks for humans and agents

spriteproof inspect SOURCE [--config FILE | --grid COLSxROWS] [--out FILE.spriteproof.json]
spriteproof align SOURCE --ground [--config FILE | --grid COLSxROWS] [--out FILE.spriteproof.json]
spriteproof plan SOURCE --request TEXT [--strategy hybrid|local|small|model] [--consensus] [--config FILE | --grid COLSxROWS] [--out PLAN.json]
spriteproof apply SOURCE --plan PLAN.json [--config FILE | --grid COLSxROWS] --out NEW.spriteproof.json
spriteproof compare OLD NEW [--grid COLSxROWS] [--accept-art]
spriteproof reimport PROJECT NEW --action NAME --accept-art --out FILE.spriteproof.json
spriteproof export SOURCE [--out DIR] [--engine godot] [--config FILE | --grid COLSxROWS]
spriteproof verify [EXPORT_DIR] [--against SOURCE] [--engine godot] [--godot EXECUTABLE]

SOURCE: PNG, PNG directory, action subdirectories, *.spriteproof.json, config JSON or @demo.
Annotations: use SpriteProofConfig/1 (see examples/ember.json) or a saved editor project.
--ground adjusts confirmed, non-manual ground contacts only. Unlabeled frames need review.
Plan tries local rules first. --strategy local forbids inference. --strategy model uses RC1.
--strategy small accepts local rules or a single-clip direction choice. Otherwise review.
Fallback requires SPRITEPROOF_BASE_URL (loopback) and SPRITEPROOF_MODEL.
Hybrid/model send request, action names and counts. Small masks the matched name.
Review the preview before offline apply.
--consensus requires the same frame set in at least two of three replies.
--accept-art acknowledges redrawn pixels after visual review. Geometry checks stay active.
--out / -o always creates a new path. Defaults: <input>.aligned.spriteproof.json or <input>.export.
--json prints a single SpriteProofReport/1 object on stdout, including on failure.
Exit 0 pass, 1 findings or review, 2 usage/input/output/tool error. --help, --version`;
const specs = {
  inspect: ['config', 'grid', 'out'],
  align: ['config', 'grid', 'out', 'ground'],
  plan: ['config', 'grid', 'request', 'strategy', 'consensus', 'out'],
  apply: ['config', 'grid', 'plan', 'out'],
  compare: ['grid', 'accept-art'],
  reimport: ['action', 'accept-art', 'out'],
  export: ['out', 'engine', 'grid', 'config'],
  verify: ['engine', 'godot', 'against'],
};
const strings = [
  'strategy',
  'plan',
  'request',
  'grid',
  'config',
  'out',
  'action',
  'engine',
  'godot',
  'against',
];
const opts = {
  json: { type: 'boolean' },
  ground: { type: 'boolean' },
  consensus: { type: 'boolean' },
  'accept-art': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
};
for (const name of strings) opts[name] = { type: 'string' };
opts.out.short = 'o';
const messages = {
  size: 'Frame or project exceeds the size limits.',
  format: 'Invalid SpriteProof project, name, state or anchor.',
  duplicate: 'Duplicate action name or frame ID.',
  grid: 'Grid must divide the image evenly and contain at most 240 cells.',
  count: 'Frame count changed.',
  order: 'Frame order changed.',
  identity: 'Frame identity changed.',
  resize: 'Source dimensions changed.',
  layout: 'Sheet identity or grid layout changed.',
  blankChange: 'Empty frame positions changed.',
  swap: 'Previous frame pixels moved to a different slot.',
  atlasSize: 'Atlas exceeds the size limit. Reduce the image sizes or anchor spread.',
};
const defaultStem = (src) =>
  src === '@demo'
    ? path.resolve('Ember')
    : path.resolve(src).replace(/(?:\.spriteproof)?\.json$|\.png$/i, '');
function execute(command, args, options) {
  check(Object.hasOwn(specs, command), 'USAGE', 'Unknown command. Use spriteproof --help.');
  if (command === 'verify' && !args.length) args = ['.'];
  const allowed = specs[command];
  for (const [key, val] of Object.entries(options)) {
    check(
      key === 'json' || allowed.includes(key),
      'USAGE',
      'Unsupported option for ' + command + ': --' + key
    );
    check(val !== '', 'USAGE', 'Empty --' + key + ' value.');
  }
  check(
    args.length === (['compare', 'reimport'].includes(command) ? 2 : 1) && args.every(Boolean),
    'USAGE',
    'Invalid arguments for ' + command + '. Use spriteproof --help.'
  );
  check(
    !options.engine || ['godot', 'atlas'].includes(options.engine),
    'ENGINE',
    'Supported engines: atlas, godot.'
  );
  check(!options.godot || options.engine === 'godot', 'USAGE', 'Use --godot with --engine godot.');
  const [src, other] = args,
    accept = options['accept-art'];
  if (command === 'verify') return verify(src, options, options.against ? load(options.against) : null);
  if (command === 'compare') return compare(load(src, options), load(other, options), accept);
  if (command === 'align')
    check(options.ground, 'USAGE', 'Pass --ground to adjust confirmed ground contacts.');
  if (command === 'reimport')
    check(
      accept && options.action && options.out,
      'USAGE',
      'Reimport requires --action NAME, --accept-art and a new --out FILE.spriteproof.json.'
    );
  if (command === 'plan' && options.out)
    check(
      /\.json$/i.test(options.out) && !/\.spriteproof\.json$/i.test(options.out),
      'OUTPUT',
      'Use a new plan.json (not a *.spriteproof.json project).'
    );
  const p = load(src, options);
  if (command === 'plan') return require('./planner.cjs').preview(p, options);
  if (command === 'apply') return require('./planner.cjs').apply(p, options);
  if (command === 'inspect')
    return inspect(p, command, options.out ? { output: save(p, options.out) } : {});
  if (command === 'align') {
    const { project, changes } = align(p);
    const output = save(project, options.out || defaultStem(src) + '.aligned.spriteproof.json');
    return inspect(project, command, { output, changes, changedFrames: changes.length });
  }
  if (command === 'reimport') {
    const project = replacement(p, options.action, other);
    const output = save(project, options.out);
    return inspect(project, command, {
      output,
      reimport: {
        action: options.action,
        anchorsPreserved: true,
        pixelChangedFrames: compare(p, project, true).summary.pixelChangedFrames,
      },
    });
  }
  const engine = options.engine || 'atlas';
  const output = publish(p, options.out || defaultStem(src) + '.export', engine);
  return inspect(p, command, { output, engine });
}
async function main(argv) {
  let report,
    command = Object.hasOwn(specs, argv[0]) ? argv[0] : null;
  let machine = argv.includes('--json');
  try {
    const { values, positionals, tokens } = parseArgs({
      args: argv,
      options: opts,
      allowPositionals: true,
      tokens: true,
    });
    machine = !!values.json;
    const used = new Set();
    for (const t of tokens)
      if (t.kind === 'option') {
        check(!used.has(t.name), 'USAGE', 'Repeated option --' + t.name);
        used.add(t.name);
      }
    command = positionals.shift();
    if (values.version) report = response('version', 'pass', {});
    else if (values.help || !argv.length) report = response('help', 'pass', { help });
    else report = await execute(command, positionals, values);
  } catch (e) {
    const code = e.code?.startsWith('ERR_PARSE_ARGS')
      ? 'USAGE'
      : e.code || (Object.hasOwn(messages, e.message) ? e.message.toUpperCase() : 'INPUT');
    const message =
      code === 'EEXIST'
        ? 'Refusing to overwrite ' + e.path + '. Choose a new --out path.'
        : Object.hasOwn(messages, e.message)
          ? messages[e.message]
          : e.message;
    const conflict =
      command === 'reimport' &&
      ['count', 'order', 'identity', 'resize', 'layout', 'blankChange', 'swap'].includes(e.message);
    report = conflict
      ? response(command, 'fail', {
          summary: { errors: 1, warnings: 0, findings: 1 },
          issues: [{ code: e.message, message, severity: 'error', canAutoFix: false }],
          nextSteps: [
            'Replacement blocked. Restore the original layout and identities or import a new action.',
          ],
        })
      : response(command ?? null, 'error', { error: { code, message } });
  }
  const stream = machine || report.status !== 'error' ? process.stdout : process.stderr;
  stream.write((machine ? JSON.stringify(report, null, 2) : human(report)) + '\n');
  process.exitCode = report.exitCode;
}
module.exports = { main };
