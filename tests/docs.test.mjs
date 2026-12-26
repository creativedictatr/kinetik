// Do the documents tell the truth? Links, file sizes, tables, versions, the license in the skill and the ZIP file.
// Needs no browser. Run: npm run test:docs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gzipSync, inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skill = path.join(root, 'plugins/kinetik/skills/kinetik');
const read = (...parts) => readFileSync(path.join(...parts), 'utf8');
const README = read(root, 'README.md'), SKILL = read(skill, 'SKILL.md'), EFFECTS = read(skill, 'references/effects.md'), GALLERY = read(root, 'index.html');
const JS = read(skill, 'assets/kinetik.js'), CSS = read(skill, 'assets/backgrounds.css');
const names = (text, pattern) => [...text.matchAll(pattern)].map(m => m[1]).sort();

const effects = JS.match(/var setups = \{([\s\S]*?)\};/)[1].match(/\w+(?=:)/g).sort();
const backgrounds = names(CSS, /^\.kx-bg--(\w+) \{/gm);
const shapes = names(read(skill, 'assets/kinetik.css'), /^\.(kx-(?:blob|orbit|eq)) \{/gm);
const scenes = readdirSync(path.join(skill, 'scenes')).map(f => f.replace('.html', '')).sort();

test('every link in the documents leads somewhere', () => {
  const documents = ['README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'APP-MAP.md', 'plugins/kinetik/README.md', 'plugins/kinetik/skills/kinetik/SKILL.md', 'plugins/kinetik/skills/kinetik/references/effects.md'];
  // the way GitHub makes the address of a heading
  const anchors = file => read(file).match(/^#{1,6} .+$/gm).map(h => h.replace(/^#+ /, '').toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-'));
  const broken = [];
  for (const doc of documents) for (const [, target] of read(root, doc).matchAll(/(?:\]\(|(?:href|src)=")([^)"\s]+)/g)) {
    if (/^(https?:|\/|data:)/.test(target) || target === '#start' || target === '#install') continue;   // other sites, and the examples in code
    const [file, anchor] = target.split('#'), full = file ? path.resolve(root, path.dirname(doc), file) : path.join(root, doc);
    if (/^(kinetik|backgrounds)\.(js|css)$|^shape\.svg$/.test(file)) continue;   // example code: files next to the reader's page
    if (!existsSync(full)) broken.push(`${doc}: ${target}`);
    else if (anchor && !anchors(full).includes(anchor)) broken.push(`${doc}: no heading for #${anchor}`);
  }
  assert.deepEqual(broken, []);
});

test('the gallery links to files and not to folders, which a web server does not list', () => {
  const targets = names(GALLERY.replace(/<pre>[\s\S]*?<\/pre>/g, ''), /(?:href|src)="(?!https?:|data:|#)([^"#?]+)"/g);
  assert.ok(targets.length > 12);
  assert.deepEqual(targets.filter(t => t.endsWith('/') || !existsSync(path.join(root, t))), []);
});

test('README, skill and reference name every effect, background, shape and scene', () => {
  assert.deepEqual(names(SKILL, /^\| `(\w+)` \| [^|]+ \| [^|]+ \|$/gm).filter(n => effects.includes(n)), effects, 'effects in SKILL.md');
  assert.deepEqual(names(README.match(/\*\*11 effects\*\*.*/)[0], /`(\w+)`/g), effects, 'effects in README.md');
  assert.deepEqual(names(EFFECTS, /^#{2,3} (\w+)$/gm).filter(n => effects.includes(n)), effects, 'effects in effects.md');
  assert.deepEqual(names(SKILL.match(/on a section: .*?\. /)[0], /`(\w+)`/g), backgrounds, 'backgrounds in SKILL.md');
  assert.deepEqual(names(README.match(/\*\*6 backgrounds\*\*.*/)[0], /`(\w+)`/g), backgrounds, 'backgrounds in README.md');
  assert.deepEqual(names(SKILL.match(/three shapes for decoration: .*?\. /)[0], /`(kx-\w+)`/g), shapes, 'shapes in SKILL.md');
  assert.deepEqual(names(README.match(/\*\*3 shapes\*\*.*/)[0], /`(kx-\w+)`/g), shapes, 'shapes in README.md');
  assert.deepEqual(names(EFFECTS, /^<div class="(kx-\w+)"/gm), shapes, 'shapes in effects.md');
  assert.deepEqual(names(GALLERY, /<div class="stage"><div class="(kx-\w+)"/g), shapes, 'shapes in the gallery');
  assert.deepEqual(names(GALLERY, /class="kx-bg kx-bg--(\w+)"><\/div>/g), backgrounds, 'backgrounds in the gallery');
  assert.deepEqual(names(SKILL, /^\| `((?!data-kx)[a-z]+-[a-z-]+)` \|/gm), scenes, 'scenes in SKILL.md');
  assert.deepEqual(names(GALLERY, /href="[^"]*scenes\/([\w-]+)\.html"/g), scenes, 'scenes in the gallery');
  assert.match(README, new RegExp(`\\*\\*${scenes.length} scenes\\*\\*`));
});

test('the defaults in the documents are the defaults in the script', () => {
  const row = (text, start) => text.split('\n').find(l => l.startsWith(start));
  for (const [effect, option] of [['split', 'stagger'], ['stagger', 'stagger'], ['scramble', 'duration'], ['count', 'duration'], ['draw', 'stagger'], ['magnetic', 'strength'], ['tilt', 'max'], ['parallax', 'speed'], ['marquee', 'speed']]) {
    const setup = JS.slice(JS.indexOf(`function setup${effect[0].toUpperCase() + effect.slice(1)}(`));
    const value = setup.match(new RegExp(`num\\(el, '${option}', (?:mode === 'chars' \\? 22 : )?([\\d.]+)\\)`))[1];
    assert.ok(row(SKILL, `| \`${effect}\` |`).includes(value), `${effect}: ${option} is ${value}, SKILL.md says ${row(SKILL, `| \`${effect}\` |`)}`);
    const section = EFFECTS.slice(EFFECTS.search(new RegExp(`^#{2,3} ${effect}$`, 'm'))).split(/\n#{2,3} /)[0] + EFFECTS.slice(EFFECTS.search(new RegExp(`^#{2,3} ${effect}$`, 'm')) + 5).split(/\n#{2,3} /)[0];
    assert.ok(section.includes(`\`${value}\``), `${effect}: effects.md does not name the default ${value} of ${option}`);
  }
});

test('the file sizes in README.md and SKILL.md are right', () => {
  const rows = [...README.matchAll(/^\| `([\w.]+)` \| ([\d.]+) KB \| ([\d.]+) KB \|$/gm)];
  assert.equal(rows.length, 3);
  for (const [, file, raw, packed] of rows) {
    const data = readFileSync(path.join(skill, 'assets', file));
    for (const [said, real] of [[raw, data.length], [packed, gzipSync(data, { level: 9 }).length]]) assert.ok(Math.abs(said * 1000 - real) <= (said.includes('.') ? 50 : 500), `${file}: ${said} KB in README.md, ${real} bytes on disk`);
  }
  const [, raw, packed] = SKILL.match(/`assets\/kinetik\.js` \((\d+) KB, (\d+) KB with gzip\)/);
  assert.deepEqual([raw, packed], [rows[0][2], rows[0][3]]);
});

test('README and gallery give the same install steps', () => {
  for (const line of ['/plugin marketplace add creativedictatr/kinetik', '/plugin install kinetik@kinetik']) { assert.ok(README.includes(line)); assert.ok(GALLERY.includes(line)); }
  assert.ok(README.includes('**Plugins** in the sidebar, then **Add → Upload plugin**') && GALLERY.includes('Plugins → Add → Upload plugin'));
  const market = JSON.parse(read(root, '.claude-plugin/marketplace.json')), plugin = JSON.parse(read(root, 'plugins/kinetik/.claude-plugin/plugin.json'));
  assert.deepEqual([market.name, market.plugins[0].name, plugin.name], ['kinetik', 'kinetik', 'kinetik']);
});

test('every place names the same version', () => {
  const json = f => JSON.parse(read(root, f)), market = json('.claude-plugin/marketplace.json');
  const versions = { script: JS.match(/version: '([^']+)'/)[1], package: json('package.json').version, lock: json('package-lock.json').version, plugin: json('plugins/kinetik/.claude-plugin/plugin.json').version, marketplace: market.metadata.version, entry: market.plugins[0].version, reference: EFFECTS.match(/Kinetik\.version\s+\/\/ "([^"]+)"/)[1], changelog: read(root, 'CHANGELOG.md').match(/^## (\S+)/m)[1] };
  assert.equal(new Set(Object.values(versions)).size, 1, JSON.stringify(versions));
  const [, supported] = read(root, 'SECURITY.md').match(/Version (\d+\.\d+)\.x gets fixes/);
  assert.equal(supported, versions.package.replace(/\.\d+$/, ''), 'the version in SECURITY.md');
});

test('every test file has a command, and the documents name only commands that exist', () => {
  const { scripts } = JSON.parse(read(root, 'package.json'));
  for (const file of readdirSync(path.join(root, 'tests')).filter(f => f !== 'all.mjs')) assert.equal(Object.values(scripts).filter(s => s.endsWith(`tests/${file}`)).length, 1, `${file} has no command in package.json`);
  const CONTRIBUTING = read(root, 'CONTRIBUTING.md');
  for (const name of names(README + CONTRIBUTING, /npm run ([\w:]+)/g)) assert.ok(scripts[name], `npm run ${name} does not exist`);
  for (const name of Object.keys(scripts).filter(n => n !== 'test')) assert.ok(CONTRIBUTING.includes(`npm run ${name}`), `CONTRIBUTING.md does not name npm run ${name}`);
});

test('the ZIP file holds the whole skill, with its license, and can be unpacked', () => {
  assert.equal(read(skill, 'LICENSE'), read(root, 'LICENSE'), 'the license in the skill differs from the one of the repository');
  execFileSync(process.execPath, [path.join(root, 'scripts/pack.mjs')]);
  const zip = readFileSync(path.join(root, 'dist/kinetik-skill.zip')), found = {};
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
    const [size, name, extra] = [zip.readUInt32LE(at + 18), zip.readUInt16LE(at + 26), zip.readUInt16LE(at + 28)], data = at + 30 + name + extra;
    found[zip.toString('utf8', at + 30, at + 30 + name)] = inflateRawSync(zip.subarray(data, data + size)).toString('utf8');
    at = data + size;
  }
  const files = readdirSync(skill, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(skill, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
  assert.deepEqual(Object.keys(found).sort(), files.map(f => 'kinetik/' + f).sort());
  for (const f of files) assert.ok(found['kinetik/' + f] === read(skill, f), f + ' is damaged in the ZIP file');
});

test('the README of the plugin says what it does, how to ask for it and what it sends', () => {
  const text = read(root, 'plugins/kinetik/README.md');
  assert.ok(text.split(/\s+/).length >= 40);
  assert.ok(names(text, /^- "(.+)"$/gm).length >= 2, 'example requests');
  assert.match(text, /send nothing/);
  assert.doesNotMatch(JS + read(skill, 'assets/kinetik.css') + CSS, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|document\.cookie|@import|url\(["']?https?:/, 'the files do load, send or store something');
  assert.ok(!existsSync(path.join(root, 'plugins/kinetik/hooks')) && !existsSync(path.join(root, 'plugins/kinetik/.mcp.json')));
});

test('the description of the skill fits the limits of Claude', () => {
  const [, name, description] = SKILL.match(/^---\nname: (.+)\ndescription: (.+)\n/);
  assert.ok(name.length <= 64 && /^[a-z0-9-]+$/.test(name));
  assert.ok(description.length <= 1024, `${description.length} characters`);
  assert.match(description, /Do not use for dashboards/);
});
