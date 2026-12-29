// Regenerate the original PNGs and the reference viewer data using the editor.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
async function main() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(path.join(root, 'index.html')).href);
    const assets = await page.evaluate(() => {
      const p = Files.example(),
        assets = {};
      const sheet = FoxArt.canvas(96 * 4, 92 * 2);
      for (const [ai, a] of p.actions.entries())
        for (const [i, f] of a.frames.entries()) {
          assets['examples/' + a.name + '/' + f.id] = f.canvas.toDataURL();
          if (ai) {
            assets['examples/Walk-v2/' + f.id] = FoxArt.fox(true, i, true).toDataURL();
            sheet.getContext('2d').drawImage(f.canvas, (i % 4) * 96, Math.floor(i / 4) * 92);
          }
        }
      assets['examples/walk-grid.png'] = sheet.toDataURL();
      const { meta, canvas } = Files.render(p);
      assets['godot/atlas.png'] = canvas.toDataURL();
      assets['godot/spriteproof.json'] = JSON.stringify(meta, null, 2) + '\n';
      return assets;
    });
    for (const [key, value] of Object.entries(assets)) {
      const name = path.join(root, key);
      fs.mkdirSync(path.dirname(name), { recursive: true });
      fs.writeFileSync(name, key.endsWith('.png') ? Buffer.from(value.split(',')[1], 'base64') : value);
    }
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
