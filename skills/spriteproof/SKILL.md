---
name: spriteproof
description: Inspect side-view 2D sprite PNG sequences, regular sheets and SpriteProof projects for foot drift, clipping and reimport changes. Use after generating or replacing animation frames, to align confirmed contacts or verify atlas and Godot 4 exports.
---

# SpriteProof

Use Node.js 20+ and the bundled CLI. Resolve `scripts/spriteproof.cjs` relative to this SKILL.md. Keep the caller's working directory. In the examples below, replace `sp` with `node "<skill-directory>/scripts/spriteproof.cjs"`. Use `sp --help` for syntax. The editor and Godot are optional for basic checks.

## Check before editing

- Run `sp inspect SOURCE --json`. A directory groups immediate action subfolders, or a flat set of PNGs in natural filename order. For a sheet add `--grid 4x2` with the actual column and row counts. A saved project or an annotation config can be the source directly.
- Parse stdout even on nonzero exit. Code 0 passes, 1 means findings or review, 2 means a usage, file or tool error. Report action, frame ID, issue code, signed gap in px and eligibility. Positive gaps float above the baseline.
- New PNGs have unknown contact. Look for trusted project annotations or a user-provided config. Without them, report which frames need ground/air decisions and offer `inspect SOURCE --out review.spriteproof.json` for the editor. Do not infer contact from the lowest pixel alone.

## Optional selective alignment

For an authorized subset, preview offline with `sp plan SOURCE --strategy local --request TEXT --out plan.json --json`. With an explicitly configured model, use `--strategy small` for a single named clip and a direction, or `--strategy hybrid --consensus` for complex conditions. Hybrid can send request, action names and counts to `SPRITEPROOF_BASE_URL`. Small sends the normalized request with the matched name masked. Both can misunderstand requests. For read-only work use inspect. Check `route` and `voting.calls`. Set `SPRITEPROOF_MODEL` to the intended model. Do not guess a gateway. Check the exact proposed frames and exclusions against the request. A preview can exit 1 because the source still has offsets. Stop on disagreement, unclear scope or missing annotations. For an approved matching plan use `sp apply SOURCE --plan plan.json --out fixed.spriteproof.json --json` offline. Repeat any grid or config options. Verify the saved output. For full alignment there is no need to call a model.

## When requested

- For approved fixes run `sp align SOURCE --ground --out fixed.spriteproof.json --json` and inspect the result. Use fresh paths. Only frames with `canAutoFix` qualify. Preserve manual anchors, airborne motion, uncertain contacts and empty slots.
- Compare with `sp compare OLD NEW --json`. Check artwork changes visually for pose order. After confirming the replacement, run `sp reimport OLD_PROJECT NEW_PNG_DIR --action Walk --accept-art --out next.spriteproof.json --json`. Compare the projects again. Stop on count, order, ID, layout or anchor conflicts. The acknowledgment only accepts reviewed pixel edits.
- Run `sp export PROJECT --out build --json` and `sp verify build --against PROJECT --json`. For Godot add `--engine godot` to both commands. Verification uses the bundled reference scene and an external Godot 4 executable via `--godot` or `GODOT4`. Distinguish data consistency, headless checks and rendered evidence. If Godot is unavailable, report that limitation.

For a reproducible smoke test, `sp inspect @demo --json` should exit 1 with seven +12 px offsets. Align it to a new file and verify that Walk frame 04 retains a 5 px lift and Idle frame 02 retains X = 49. The CLI and skill ship together. Link the complete skill directory so the relative launcher can find the package.
