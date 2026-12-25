// npm test: all test files, one after the other. npm test -- page.html: only the smoke test, on that page.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url)), given = process.argv.slice(2);
const runs = given.length ? [['smoke.mjs', ...given]] : [['--test', 'docs.test.mjs'], ['--test', 'runtime.test.mjs'], ['--test', 'contrast.test.mjs'], ['smoke.mjs']];
const results = runs.map(args => spawnSync(process.execPath, args.map(a => /^(docs|runtime|contrast|smoke)\.(test\.)?mjs$/.test(a) ? path.join(here, a) : a), { stdio: 'inherit' }).status);
process.exit(results.every(status => status === 0) ? 0 : 1);
