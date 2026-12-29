# SpriteProof 0.3.0-rc.3

[简体中文](README.md) · [Download the AI preview ZIP](https://github.com/amaduesCS/SpriteProof/releases/download/v0.3.0-rc.3/SpriteProof-0.3.0-rc.3.zip) · [Release notes](https://github.com/amaduesCS/SpriteProof/releases/tag/v0.3.0-rc.3) · [Godot 4 project](godot/project.godot) · [Source sprites](examples/)

Check whether a side-view character's feet leave the ground when Idle switches to Walk. Adjust anchors against a fixed ground line, replace the art and verify the result in Godot 4.

**Unzip the download and open [index.html](index.html)** to compare the original and corrected fox animations offline. AI-assisted selection is available through the CLI below with a configured model.

![The SpriteProof editor measuring a 12 px gap before adjustment and 0 px after](docs/editor-en.png)

## Local model harness · release candidate

Preview a subset with `plan`, check each proposed change, then save a separate file with `apply`. Try an offline plan with Node.js 20+.

```sh
node bin/spriteproof plan @demo --strategy local --request 'Fix Walk floating gaps over 3 px' --json
```

- `local` uses bounded rules only. The default `hybrid` can fall back to a configured model for conditions. `model` keeps the original strict model path.
- `small` allows a weak model to pick a direction for a single explicitly named clip when the rules cannot resolve a request. Other unsupported cases go to review. The model can mistake motion for error direction or propose unwanted changes. For read-only work use `inspect`.
- On 120 newly written requests, Qwen3 1.7B in `small` mode achieved 70.0% exact selections over three rounds versus 39.2% with local rules alone. Qwen4 35B did best with `hybrid` at 109/120 in one round. These are annotated tests with controlled pixel variations. They do not measure visual understanding.

See [transfer results and reproduction](docs/generalization.md#english), [setup and examples](docs/harness.md#english), [earlier results](docs/harness-results.md) and [test instructions](bench/general/transfer.cjs). Only the optional planner uses a loopback model endpoint, which may forward request text and action metadata. No images are sent. For all eligible frames use offline `align --ground`.

## Command line

[Frame-by-frame results](docs/inspect-demo.md) · [JSON report](docs/inspect-demo.json) · [Contact annotations](examples/ember.json) · [Agent Skill](skills/spriteproof/SKILL.md)

From the extracted source directory, run the following with Node.js 20+. The CLI bundles PNG support and shares contact, alignment and atlas rules with the editor. Basic commands require no npm install, browser or engine. `@demo` resolves the bundled, uncorrected input from any working directory.

```sh
node bin/spriteproof --version
node bin/spriteproof inspect @demo --json
node bin/spriteproof align @demo --ground --out fixed.spriteproof.json
node bin/spriteproof export fixed.spriteproof.json --out atlas
node bin/spriteproof verify atlas --against fixed.spriteproof.json --json
```

The second command intentionally exits **1**. Seven frames float 12 px above ground. Run these lines separately or handle that exit code explicitly. Alignment brings those seven gaps to zero, preserves the 5 px lift on `walk_04.png` and leaves the hand-placed X = 49 on `idle_02.png`. Open `fixed.spriteproof.json` in the editor through the project menu. Editor saves work in the CLI too.

To install the CLI locally in another directory, start in an empty folder and substitute the actual archive path below. The npm package contains the CLI, Skill, examples and engine templates. Use the source ZIP for the full offline editor and tests.

```sh
npm install --offline --no-save --ignore-scripts /path/to/spriteproof-0.3.0-rc.3.tgz
./node_modules/.bin/spriteproof --help
```

### Inputs and outputs

| Operation | Example | Result |
| --- | --- | --- |
| Inspect | `spriteproof inspect ./sprites --json` | Read a PNG, sequence, action folders, config or saved project |
| Slice | `spriteproof inspect walk.png --grid 4x2 --out review.spriteproof.json` | Split into four columns and two rows, save an editable review project |
| Align | `spriteproof align ./sprites --config contacts.json --ground -o aligned.spriteproof.json` | Adjust confirmed ground contacts with clear evidence |
| Compare | `spriteproof compare ./old ./new --json` | Check action and frame IDs, order, moved pixels, sizes, bounds, states, anchors and gaps |
| Reimport | `spriteproof reimport fixed.spriteproof.json examples/Walk-v2 --action Walk --accept-art -o next.spriteproof.json` | Replace one reviewed action and retain states and anchors |
| Export | `spriteproof export next.spriteproof.json --engine godot --out game` | Write a transparent atlas and JSON. The Godot option adds a runnable project |
| Verify | `spriteproof verify game --engine godot --against next.spriteproof.json --json` | Check export consistency against the source, then invoke Godot 4 headlessly |

- Directory inputs use natural filename order. A flat folder becomes one action named `Default`. Otherwise immediate subfolders supply action names. Mixed root PNGs and action folders require a config. Automatic discovery ignores dotfiles and deeper subfolders. Grid IDs are one-based row and column pairs such as `walk.png#1,2`.
- Bare PNGs start in review. `--ground` authorizes alignment of confirmed contacts only. Mark contact in the editor and save, or supply a `SpriteProofConfig/1` like [ember.json](examples/ember.json). Action paths resolve relative to a directly supplied config file, or relative to the input directory when using `--config`. Use `"grid": "4x2"` on a grid action.
- Omit an action's `frames` list to leave all frames unconfirmed. If supplied, list every ID in order. Set each `state` to `ground`, `air` or `review`. Explicit `anchor` values count as manual. Empty, clipped, ambiguous and manually anchored frames are protected.
- Inspect, compare and verify are read-only by default. Alignment writes `<input>.aligned.spriteproof.json` and export writes `<input>.export` unless given `--out`. All destinations must be new, including directories. Outputs can be written with unresolved issues and still exit 1.
- Visually check redrawn poses before accepting them. A pixel-only change requires review by default. `--accept-art` acknowledges those edits only. Reordered sprites, size changes or anchor conflicts still fail comparison. Reimport requires that flag and an explicit new project path. Matching names alone cannot prove that redrawn poses are in order.

### Reports and exit codes

With `--json`, stdout contains one `SpriteProofReport/1` object even for argument errors. Parse it before handling the exit code. This excerpt shows selected fields from the [real report](docs/inspect-demo.json).

```json
{
  "format": "SpriteProofReport/1",
  "version": "0.3.0-rc.3",
  "command": "inspect",
  "status": "fail",
  "exitCode": 1,
  "summary": { "actions": 2, "frames": 12, "autoFixable": 7 }
}
```

| Exit | Status | Meaning |
| --- | --- | --- |
| 0 | `pass` | Checks passed |
| 1 | `review` or `fail` | Review frame issues, comparison changes or verification failures. Check `output` for any written result |
| 2 | `error` | Read `error.code` and `error.message` for usage, file, destination or tool errors |

Each frame in `actions[].frames[]` has a stable ID, zero-based index, bounds, contact state, anchor, `beforeGap`, `gap`, `canAutoFix` and a protection reason. Use `issues[].code` and `severity` to classify findings. Changes appear in `changes`. The CLI adds checksums for the PNG and metadata. Web and legacy exports lack these checksums. Verification still recomputes layout, bounds, gaps and padding. Add `--against` to compare every decoded RGBA byte against a source project. Checksums detect changes without establishing provenance.

`verify` defaults to the current directory. With `--engine godot`, supply `--godot /path/to/godot`, set `GODOT4`, or place Godot 4 on PATH. The verifier checks supplied viewer scripts against the template, then loads validated data with its own viewer in a temporary directory. Plain atlases work too. A missing engine exits 2. `verification.ok` describes file consistency. Open frame issues can still cause exit 1. Headless checks cover data only. See below for rendered captures.

### Codex and Claude Code

Keep the entire source tree or installed npm package together. From its root, link [skills/spriteproof](skills/spriteproof/) into your agent's skills directory. This example preserves any existing installation. For Claude Code you can set the destination to `$HOME/.claude/skills/spriteproof`.

```sh
dest="${CODEX_HOME:-$HOME/.codex}/skills/spriteproof"
if [ ! -e "$dest" ] && [ ! -L "$dest" ]; then
  mkdir -p "$(dirname "$dest")"
  ln -s "$PWD/skills/spriteproof" "$dest"
fi
node "$dest/scripts/spriteproof.cjs" --version
```

In a new session that discovers the skill, try “Use $spriteproof to inspect ./sprites. Report each issue, align only confirmed contacts, save a new project and verify the export.” The launcher locates the CLI through the link and resolves sprite paths from the caller's directory. Update the link if the package moves. This build includes the CLI, optional model planning, local Skill, generic atlases and Godot 4 viewer. MCP and dedicated Phaser, Cocos and Unity adapters are outside this release.

## Try it

Extract the whole folder and double-click [index.html](index.html). Click **EN** in the top bar. The editor runs locally in a modern browser. All scripts and demo assets are included. No server, account, installation or internet connection is required.

1. The sample opens on Ember the fox courier's `walk_01.png` with adjustments already applied. The left view uses the original reference. The right view shows the export position. Click **Reset** to reproduce a 12 px gap on both sides, then **Align feet** to bring the right gap to 0.
2. Press Space to play or pause. Use ← and → to step. Select **Idle** or **Walk** to loop one action, or **Sequence** to see the transition. The timeline scrolls horizontally.
3. Select Walk frame 4. A deliberate 5 px lift is marked **Airborne**. Single-frame and batch alignment both skip it.
4. Drag the character in the right view or press Shift + an arrow key to nudge by one pixel. Undo with ⌘ / Ctrl + Z and add Shift to redo. **Fit** recomputes one camera for both views across all actions.

The 104 px idle frames and 92 px walk frames each have 6 px of transparent space below the boots. With their top-left corners aligned, the soles sit at Y = 98 and Y = 86. That 12 px difference belongs to this example. Measurements for your own art come from its pixels.

## Import your art

- Choose **Import → New project**. Select one action's transparent PNG sequence, or use **Regular sheet** and enter column and row counts. Check the thumbnails. Use **Sort by name** if needed. Sheets are read left to right, top to bottom and must divide evenly.
- Choose **Add action** for each additional set. Use a unique name per action. The first nonempty frame establishes the common horizontal center and the original baseline at its visible bottom edge. Imported frames start in **Review**.
- Set **Ground** or **Airborne** per frame. **Inspect all frames** lets you filter actions, edit states and select frames. Mark intentional lifts first, then mark the remaining contacts as grounded. **Align selected** processes selected, confirmed ground contacts with clear evidence. It preserves manual anchors and horizontal coordinates. **Reset selected** clears the selected anchors' manual placements.
- Anchors use each source image's top-left corner as the origin. X increases right and Y increases down. Raising anchor Y moves the character up. The gap is the anchor Y minus the lower edge of the last non-transparent row. Positive values float above the ground and negative values sink below it.
- Click the save icon or press ⌘ / Ctrl + S to download a `*.spriteproof.json` project. It contains PNG pixels, actions, anchors, states, FPS and the selected frame. Reopen it from the project name menu. Save before closing the page. Undo history is session-only. Project files contain the art itself, so check them before sharing.

## Check a reimport

In the built-in sample select Walk frame 1 and press Shift + ← to move X from 48 to 49. Export a Godot project. Choose **Import → Reimport**, select Walk and load all eight blue-scarf PNGs from [Walk-v2](examples/Walk-v2/). Review each old and new pair, confirm and apply. X should still be 49 and Walk frame 4 should still be 5 px above ground. Export a second project to compare.

Sequence identities use the action name and original filename. Grid identities also include the sheet name, layout and cell position. Changes to identity, order, dimensions, count or empty slots block replacement and leave the project intact. The editor also flags exact old pixel patterns that appear at a new index. When every frame is redrawn, matching names cannot establish pose order. Check the pairs visually. Import structural changes as a new action.

[Idle](examples/Idle/) and [Walk](examples/Walk/) contain the source frames. Try [walk-grid.png](examples/walk-grid.png) with 4 columns and 2 rows. To rebuild the sample from scratch, mark Walk frame 4 airborne and set its Y to 86. Confirm ground contact for the rest and align them together.

## Export to a game

**Export** offers an atlas ZIP, separate PNG and JSON files, or a complete Godot 4 project. The PNG contains only sprite pixels and transparent padding. Frames still in review are exported at their current anchors.

| File | Use |
| --- | --- |
| `atlas.png` | Uniform transparent cells preserving complete source images with at least 2 px of padding |
| `spriteproof.json` | Runtime metadata including actions, frame IDs, atlas rectangles, sizes, pivot, original base, contacts and issues |
| `project.godot` | Extract the viewer ZIP, import this file into Godot 4 and press F5 |

For a custom player, draw each frame's `rect` with its top-left corner at the world contact point minus the common `pivot`. Per-frame `offset = pivot − anchor` is already baked into the atlas. Units are pixels and rectangles exclude the right and bottom edges. See [viewer.gd](godot/viewer.gd) for the full placement logic. Reopen the saved project file for further editing.

### Verify in Godot 4

A [ready-to-run sample](godot/project.godot) is included. Its left panel uses the original registration and the right panel shows the adjustments. Space pauses, arrows step, Tab switches actions and R reloads the atlas and metadata from disk.

This loop uses frames captured from the Godot 4.5.1 viewport. The first pass uses the red scarf and the second uses the blue replacement. Both keep the manual anchor (49, 86) on Walk frame 1.

![Godot playback before and after replacing the scarf art, 12 frames each](docs/godot.gif)

Run these commands from the project root. Substitute your local Godot 4 executable for `godot`. The last command expects two exports extracted into folders A and B.

```sh
godot --headless --path godot -- --check
godot --path godot -- --capture=/tmp/spriteproof-frames
godot --headless --path B -- --check --compare="$PWD/A/spriteproof.json"
```

- `--check` decodes the PNG and checks atlas bounds, visible regions, pivots and both sets of gaps. Headless checks cover data only.
- `--capture` requires a graphical display. It saves a PNG for each rendered frame. At integer scale it also checks both views at the center of every fully opaque sprite pixel. Inspect downscaled and partially transparent pixels visually.
- `--compare` checks action identities, frame order, dimensions, anchors and contact states across two exports. Failed checks return a nonzero exit code.

## Development and tests

The browser loads plain scripts from [src/](src/). [core.js](src/core.js) holds pure project rules, [files.js](src/files.js) handles PNGs, projects and ZIPs, and [art.js](src/art.js) draws the original character and landscape.

```sh
npm test
npm ci
npx playwright install chromium
npm run test:browser
GODOT4=/path/to/godot SP_RENDER=1 npm run test:browser
```

Core and CLI tests cover JSON, exit codes, protected frames, idempotence, reimports and export consistency. Set GODOT4 for a real headless run during npm test. Use npm run demo:report to regenerate the sample report.

Core tests require Node.js 20+ and npm. Browser tests also need Playwright and `unzip`. They open the local file, import, download, reload and replace sprites, then compare every decoded RGBA pixel. Set `SP_BROWSER=firefox` to use an installed Playwright Firefox. Omit `SP_RENDER` for headless Godot checks only or omit `GODOT4` for browser tests only. Test artifacts go to a temporary folder by default.

After editing the Godot viewer, run `npm run embed` to refresh the offline export template. Run `npm run examples` after editing the sample art to regenerate the source PNGs and viewer data.

## Scope and limits

- Designed for short side-view actions such as idle and walk. Contact uses transparency. Weapons, tails, effects and shadows may extend below a foot. Ambiguous pixels and edge risks require manual placement. Pixels closer than 2 px to an edge trigger a warning. Existing clipping cannot be undone. Transparent frames keep their slots.
- Static PNG frames and regular sheets without gutters. One project-wide rate from 1 to 30 FPS. Up to 240 frames, 2048 px per frame side, 12 million source pixels and 80 MiB per input batch or saved project. Source sheets and output atlases are limited to 8192 px per side. Atlas area is capped at 16,777,216 pixels. Anchors range from −4096 to 4096 px.
- Tested in Chromium and Firefox and with Godot 4.5.1 on macOS. Other Godot versions, Safari and physical mobile devices remain unverified.

## License

The code and original demo art are available under the [MIT license](LICENSE). Imported artwork retains its own terms. Kenney provides the external test fixtures under [CC0](bench/general/art/README.md).

The CLI bundles synchronous pngjs 7.0.0 modules under their [MIT license](vendor/pngjs/LICENSE). See [origin and modifications](vendor/pngjs/ORIGIN.md). Images are processed as 8-bit RGBA. Source files are untouched. Color profiles, 16-bit precision and ancillary metadata are not preserved.
