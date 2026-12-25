# kinetik · Dependency-free motion for websites, and a skill for Claude

| Task | Entry | Implementation | Verification |
| --- | --- | --- | --- |
| Change or add an effect | [references/effects.md](./plugins/kinetik/skills/kinetik/references/effects.md) | [assets/kinetik.js](./plugins/kinetik/skills/kinetik/assets/kinetik.js), [assets/kinetik.css](./plugins/kinetik/skills/kinetik/assets/kinetik.css) | [tests/runtime.test.mjs](./tests/runtime.test.mjs), [tests/examples.test.mjs](./tests/examples.test.mjs) |
| Change a background | [references/effects.md](./plugins/kinetik/skills/kinetik/references/effects.md#backgrounds) | [assets/backgrounds.css](./plugins/kinetik/skills/kinetik/assets/backgrounds.css) | [tests/shapes.test.mjs](./tests/shapes.test.mjs), [tests/contrast.test.mjs](./tests/contrast.test.mjs) |
| Change a scene | [SKILL.md](./plugins/kinetik/skills/kinetik/SKILL.md#scenes) | [scenes/](./plugins/kinetik/skills/kinetik/scenes) | [tests/contrast.test.mjs](./tests/contrast.test.mjs), [tests/smoke.mjs](./tests/smoke.mjs) |
| Change the gallery | [index.html](./index.html) | [media/](./media) | [tests/smoke.mjs](./tests/smoke.mjs) |
| Change what Claude is told | [SKILL.md](./plugins/kinetik/skills/kinetik/SKILL.md) | [marketplace.json](./.claude-plugin/marketplace.json), [plugin.json](./plugins/kinetik/.claude-plugin/plugin.json) | [tests/docs.test.mjs](./tests/docs.test.mjs) |
| Make the ZIP file for a release | [package.json](./package.json) | [scripts/pack.mjs](./scripts/pack.mjs) | [tests/docs.test.mjs](./tests/docs.test.mjs) |
