/* Exercise the real file:// UI, file chooser, downloads, PNG pixels and reload.
   Optional GODOT4 points to a local executable. Set SP_RENDER=1 with a display. */
const { chromium, firefox } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { execFileSync, spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..');
const out = process.env.SP_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'spriteproof-test-'));
fs.mkdirSync(out, { recursive: true });
const sets = (name) =>
  fs
    .readdirSync(path.join(root, 'examples', name))
    .filter((f) => f.endsWith('.png'))
    .sort()
    .map((f) => path.join(root, 'examples', name, f));
const readJSON = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function engine(dir, old) {
  const exe = process.env.GODOT4;
  if (!exe) return;
  const args = ['--path', dir, '--quit-after', '160', '--'];
  if (old) args.push('--compare=' + path.join(old, 'spriteproof.json'));
  const run = (options) => execFileSync(exe, options, { timeout: 45000, encoding: 'utf8' });
  const text = run(['--headless', ...args, '--check']);
  console.log(text.trim());
  assert.match(text, /ATLAS OK  frames=12/);
  if (old) {
    assert.match(text, /REIMPORT OK  frames=12/);
    const invalid = readJSON(path.join(old, 'spriteproof.json'));
    invalid.actions[1].frames[0].anchor.x++;
    const probe = path.join(out, 'wrong-anchor.json');
    fs.writeFileSync(probe, JSON.stringify(invalid));
    const mismatch = spawnSync(
      exe,
      ['--headless', '--path', dir, '--quit-after', '20', '--', '--check', '--compare=' + probe],
      { timeout: 30000, encoding: 'utf8' }
    );
    assert.equal(mismatch.status, 1);
    assert.match(mismatch.stderr, /Reimport changed/);
    console.log('PASS  Godot rejects a one-pixel anchor mismatch');
  }
  if (process.env.SP_RENDER === '1') {
    const target = dir + '-render';
    const result = run([...args, '--capture=' + target]);
    console.log(result.trim());
    assert.match(result, /RENDER OK  frames=12  opaque_samples=[1-9]/);
    assert.equal(fs.readdirSync(target).filter((f) => f.endsWith('.png')).length, 12);
  }
}

async function main() {
  const launcher = process.env.SP_BROWSER === 'firefox' ? firefox : chromium;
  const browser = await launcher.launch({ executablePath: process.env.SP_EXECUTABLE });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const errors = [],
      network = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) network.push(r.url());
    });
    page.setDefaultTimeout(5500);
    const click = (selector) => page.click(selector);
    const wait = (selector) => page.locator(selector).first().waitFor();
    const current = () =>
      page.evaluate(() => {
        const { p, ai, fi } = Editor.state,
          f = p.actions[ai].frames[fi];
        return {
          ai,
          fi,
          id: f.id,
          x: f.anchor.x,
          y: f.anchor.y,
          manual: f.manual,
          state: f.state,
          gap: Proof.gap(f),
          before: Proof.gap(f, p.base),
          fp: f.info.fingerprint,
          count: Proof.frames(p).length,
        };
      });
    async function download(selector, name) {
      const pending = page.waitForEvent('download');
      await click(selector);
      const d = await pending;
      const dest = path.join(out, name || d.suggestedFilename());
      await d.saveAs(dest);
      assert.ok(fs.statSync(dest).size > 1);
      return dest;
    }
    async function godot(name) {
      await click('#export');
      const zip = await download('#out-godot', name + '.zip');
      const dest = path.join(out, name);
      execFileSync('unzip', ['-oq', zip, '-d', dest]);
      for (const file of ['viewer.gd', 'project.godot', 'main.tscn'])
        assert.equal(
          fs.readFileSync(path.join(dest, file), 'utf8'),
          fs.readFileSync(path.join(root, 'godot', file), 'utf8')
        );
      return dest;
    }
    const open = async (file) => {
      await page.setInputFiles('#openFile', file);
      await page.waitForFunction(
        () => !document.getElementById('modal').open || !!document.getElementById('confirmLoad')
      );
      if (await page.isVisible('#confirmLoad')) await click('#confirmLoad');
    };
    const choose = async (files) => {
      await page.setInputFiles('#png', files);
      await wait('#previewList .preview');
    };
    await page.goto(pathToFileURL(path.join(root, 'index.html')).href);
    await wait('#timeline .selected');
    await page.waitForFunction(() => document.querySelector('#raw').width > 400);
    assert.equal((await current()).before, 12);
    assert.equal((await current()).gap, 0);
    await page.screenshot({ path: path.join(out, 'editor.png') });
    await click('#language');
    assert.equal(await page.textContent('.viewport.before .viewport-tag span'), 'Original');
    await page.screenshot({ path: path.join(out, 'editor-en.png') });
    await click('#language');
    await click('#reset');
    assert.equal((await current()).gap, 12);
    await click('#undo');
    assert.equal((await current()).gap, 0);
    await click('#redo');
    await click('#snap');
    assert.equal((await current()).gap, 0);
    await click('#prev');
    assert.equal((await current()).ai, 0);
    await click('#next');
    assert.equal((await current()).ai, 1);
    await click('#play');
    await page.waitForFunction(() => Editor.state.fi > 0);
    await click('#play');
    await click('.group:nth-child(2) .tile:nth-child(4)');
    assert.equal((await current()).state, 'air');
    assert.equal((await current()).gap, 5);
    assert.ok(await page.isDisabled('#snap'));
    await click('#checker');
    await click('#guide');
    await click('#checker');
    await click('#guide');
    await page.selectOption('#fps', '10');
    await page.selectOption('#fps', '8');
    await click('#save');
    console.log('PASS  demo, playback, transition, undo, redo, air, language');

    // Feed the editor the original PNGs, not project internals.
    await click('#import');
    await click('#mode-new');
    await page.fill('#docName', 'Reimport case');
    await choose(sets('Idle'));
    await click('#applyImport');
    assert.equal((await current()).count, 4);
    assert.equal((await current()).state, 'review');
    await click('#import');
    await click('#mode-add');
    await page.fill('#actionName', 'Walk');
    await choose(sets('Walk'));
    await click('#applyImport');
    assert.equal((await current()).count, 12);
    assert.equal((await current()).gap, 12);
    assert.ok(await page.isDisabled('#snap'));
    await click('#batch');
    await page.selectOption('#state-7', 'air');
    await click('#markGround');
    await click('#alignBatch');
    assert.equal((await current()).gap, 0);
    await click('.group:nth-child(2) .tile:nth-child(4)');
    assert.equal((await current()).gap, 17);
    await page.fill('#y', '86');
    await page.press('#y', 'Enter');
    assert.equal((await current()).gap, 5);
    assert.ok(await page.isDisabled('#snap'));
    await click('.group:nth-child(2) .tile:first-child');
    const { x, y, width, height } = await page.locator('#fixed').boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + 26, y + height / 2);
    await page.mouse.up();
    assert.ok((await current()).x < 48);
    await click('#undo');
    await page.keyboard.press('Shift+ArrowLeft');
    const manual = await current();
    assert.equal(manual.x, 49);
    assert.equal(manual.y, 86);
    assert.equal(manual.manual, true);
    await click('#batch');
    await click('#resetBatch');
    assert.deepEqual(await current(), manual);
    await click('#undo');
    const project = await download('#save', 'saved.spriteproof.json');
    const a = await godot('v1');
    await click('#reset');
    await click('#prev');
    await open(project);
    assert.deepEqual(await current(), manual);
    console.log('PASS  import two actions, batch, drag, nudge, project round trip');

    await click('#import');
    await click('#mode-replace');
    const v2 = sets('Walk-v2');
    await page.setInputFiles('#png', v2.slice(1));
    await wait('#modalError');
    assert.ok(await page.isDisabled('#applyImport'));
    await page.setInputFiles('#png', v2.slice().reverse());
    await page.waitForFunction(() => document.querySelector('#modalError').textContent.includes('顺序'));
    assert.deepEqual(await current(), manual);
    await click('#sort');
    await wait('#previewList .preview');
    assert.ok(await page.isDisabled('#applyImport'));
    await page.check('#verified');
    await click('#applyImport');
    const changed = await current();
    assert.notEqual(changed.fp, manual.fp);
    assert.deepEqual({ ...changed, fp: manual.fp }, manual);
    await click('#undo');
    assert.deepEqual(await current(), manual);
    await click('#redo');
    assert.deepEqual(await current(), changed);
    const b = await godot('v2');
    const before = readJSON(path.join(a, 'spriteproof.json'));
    const after = readJSON(path.join(b, 'spriteproof.json'));
    assert.deepEqual(before, after);
    assert.equal(after.actions[1].frames[3].gap, 5);
    assert.equal(after.actions[1].frames[3].contact, 'air');
    assert.equal(after.actions[1].frames[0].anchor.x, 49);
    assert.ok(!fs.readFileSync(path.join(a, 'atlas.png')).equals(fs.readFileSync(path.join(b, 'atlas.png'))));
    console.log('PASS  count/order guards, explicit visual review, anchor-safe reimport');
    await click('#export');
    const atlas = await download('#out-atlas', 'atlas.zip');
    execFileSync('unzip', ['-oq', atlas, '-d', path.join(out, 'atlas')]);
    await click('#export');
    const png = await download('#out-png', 'standalone.png');
    await click('#export');
    const data = await download('#out-json', 'standalone.json');
    assert.deepEqual(readJSON(data), after);
    assert.deepEqual(fs.readFileSync(png), fs.readFileSync(path.join(out, 'atlas', 'atlas.png')));
    // Decode downloaded PNG again. Compare full RGBA source rectangles, margins included.
    const pixelCheck = await page.evaluate(async (base64) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + base64;
      await image.decode();
      const ctx = FoxArt.canvas(image.width, image.height).getContext('2d');
      ctx.drawImage(image, 0, 0);
      const p = Editor.state.p,
        meta = Proof.plan(p);
      return meta.actions.every((a, i) =>
        a.frames.every((f, j) => {
          const c = p.actions[i].frames[j].canvas;
          const src = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          const dest = ctx.getImageData(f.rect.x + f.offset.x, f.rect.y + f.offset.y, c.width, c.height).data;
          return src.every((x, k) => x === dest[k]);
        })
      );
    }, fs.readFileSync(png).toString('base64'));
    assert.ok(pixelCheck);
    console.log('PASS  PNG, JSON, atlas ZIP, Godot ZIP, all source RGBA pixels');
    engine(a);
    engine(b, a);

    await click('#import');
    await click('#mode-add');
    await page.fill('#actionName', 'Grid');
    await page.selectOption('#source', 'grid');
    await page.fill('#cols', '5');
    await page.setInputFiles('#png', path.join(root, 'examples/walk-grid.png'));
    await wait('#modalError');
    assert.ok(await page.isDisabled('#applyImport'));
    await page.fill('#cols', '4');
    await wait('#previewList .preview');
    await click('#applyImport');
    assert.equal((await current()).count, 20);
    assert.equal((await current()).fp, manual.fp);
    assert.equal((await current()).id, 'walk-grid.png#1,1');
    await click('#import');
    await click('#mode-replace');
    await choose([path.join(root, 'examples/walk-grid.png')]);
    await page.check('#verified');
    await click('#applyImport');
    const grid = await current();
    assert.equal(grid.count, 20);
    await click('#import');
    await page.setInputFiles('#png', { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('x') });
    await wait('#modalError');
    await click('#close');
    assert.deepEqual(await current(), grid);
    await page.setInputFiles('#openFile', {
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"format":"bad"}'),
    });
    await wait('#modal[open] #modalActions button');
    await click('#close');
    assert.deepEqual(await current(), grid);
    console.log('PASS  grid crop, grid replacement, bad file recovery');

    // A grid with a blank slot, clipped source pixel and a faint detached speck.
    const synthetic = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 72;
      c.height = 24;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffa732';
      ctx.fillRect(24, 4, 15, 12);
      ctx.fillRect(54, 4, 11, 12);
      ctx.fillStyle = 'rgba(255,255,255,.08)';
      ctx.fillRect(61, 19, 1, 1);
      return c.toDataURL().split(',')[1];
    });
    await click('#import');
    await click('#mode-add');
    await page.fill('#actionName', 'Risks');
    await page.selectOption('#source', 'grid');
    await page.fill('#cols', '3');
    await page.fill('#rows', '1');
    await choose([{ name: 'risk.png', mimeType: 'image/png', buffer: Buffer.from(synthetic, 'base64') }]);
    await click('#applyImport');
    assert.equal((await current()).gap, null);
    assert.ok(await page.isDisabled('#snap'));
    await click('#next');
    await click('[data-state=ground]');
    assert.match(await page.textContent('#crop'), /贴边/);
    assert.ok(await page.isDisabled('#snap'));
    await click('#next');
    await click('[data-state=ground]');
    assert.match(await page.textContent('#warning'), /零散像素/);
    assert.ok(await page.isDisabled('#snap'));
    await click('#export');
    const risk = readJSON(await download('#out-json', 'risk.json')).actions.at(-1).frames;
    assert.equal(risk[0].bounds, null);
    assert.ok(risk[1].issues.includes('edge') && risk[2].issues.includes('weak'));
    console.log('PASS  transparent slot, clipping risk and faint detached pixels');

    await page.setViewportSize({ width: 390, height: 844 });
    await click('#projectBtn');
    await click('#demo');
    await click('#confirmLoad');
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(out, 'narrow.png'), fullPage: true });
    for (const width of [320, 390, 610, 768, 960, 1200]) {
      await page.setViewportSize({ width, height: 815 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await click('#next');
      assert.ok(await page.locator('.tile.selected').isVisible());
    }

    // Interoperability in both directions: CLI project -> editor -> CLI,
    // including real PNG/JSON exports from the editor's canvas.
    const tool = (...args) =>
      JSON.parse(
        execFileSync(process.execPath, [path.join(root, 'bin/spriteproof'), ...args, '--json'], {
          encoding: 'utf8',
        })
      );
    const cliProject = tool(
      'align',
      '@demo',
      '--ground',
      '--out',
      path.join(out, 'cli.spriteproof.json')
    ).output;
    await open(cliProject);
    await click('.group:first-child .tile:nth-child(2)');
    assert.equal((await current()).x, 49);
    assert.equal((await current()).manual, true);
    await click('.group:nth-child(2) .tile:nth-child(4)');
    assert.equal((await current()).gap, 5);
    assert.equal((await current()).state, 'air');
    const back = await download('#save', 'from-editor.spriteproof.json');
    assert.equal(tool('compare', cliProject, back).changes.length, 0);
    assert.equal(tool('verify', a, '--against', project).verification.ok, true);
    assert.equal(tool('inspect', back).summary.autoFixable, 0);
    console.log('PASS  CLI ↔ editor project round trip and CLI check of browser atlas');
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    console.log('PASS  responsive widths, zero uncaught errors, no network requests');
    console.log('Artifacts:', out);
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
