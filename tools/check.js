'use strict';
// Static checks without any packages to install: node tools/check.js
// The page's scripts share one set of names, so they are also checked together, in the order index.html loads them.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '..');
const problems = [];
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const list = (dir, re) => fs.readdirSync(path.join(ROOT, dir)).filter(f => re.test(f)).map(f => dir + '/' + f);
function parse(name, text) { try { new vm.Script(text, { filename: name }); } catch (e) { problems.push(`${name}: ${e.message}\n    ${String(e.stack).split('\n')[0]}`); } }

const node = ['agent-office.js', 'hook.js', ...list('server', /\.js$/), ...list('server/parsers', /\.js$/), ...list('test', /\.js$/), ...list('tools', /\.js$/)];
const page = list('web/js', /\.js$/);
for (const f of [...node, ...page]) parse(f, require('node:module').wrap(read(f).replace(/^#!.*/, '')));

// index.html loads every script once, and every id a script asks for exists
const html = read('web/index.html');
const loaded = [...html.matchAll(/<script src="(js\/[^"]+)"/g)].map(m => 'web/' + m[1]);
for (const f of page) if (loaded.filter(x => x === f).length !== 1) problems.push(`web/index.html must load ${f} exactly once`);
for (const f of loaded) if (!fs.existsSync(path.join(ROOT, f))) problems.push(`web/index.html loads ${f}, which doesn't exist`);
parse('all page scripts together', loaded.filter(f => page.includes(f)).map(read).join('\n'));
const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
const source = page.map(f => [f, read(f)]);
const all = source.map(s => s[1]).join('\n');
for (const [, id] of all.matchAll(/\bid:'([\w-]+)'/g)) ids.add(id);
for (const [f, s] of source) for (const [, id] of s.matchAll(/\$\('([\w-]+)'\)/g)) if (!ids.has(id)) problems.push(`${f}: nothing on the page has the id "${id}"`);

// the same function written twice in one file: the second one silently wins
for (const f of [...node, ...page]) {
  const seen = new Set();
  for (const [, indent, name] of read(f).matchAll(/^( *)(?:async )?function (\w+)\(/gm)) { const key = indent + name; if (!indent && seen.has(key)) problems.push(`${f}: function ${name} is written twice`); seen.add(key); }
}

// every text shown through tr() has a Norwegian translation, and the translation keeps the same {values}
const NO = vm.runInNewContext(read('web/js/i18n.js').replace(/^translatePage\(\);$/m, '') + '\n;NO', {});
for (const [f, s] of source) for (const m of s.matchAll(/\btr\(('(?:[^'\\\n]|\\.)*')/g)) { const key = vm.runInNewContext(m[1]); if (!Object.hasOwn(NO, key)) problems.push(`${f}: no Norwegian for "${key}"`); }
const values = t => [...t.matchAll(/\{\w+\}/g)].map(m => m[0]).sort().join();
for (const [en, no] of Object.entries(NO)) if (values(en) !== values(no)) problems.push(`web/js/i18n.js: {values} differ for "${en}"`);

if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
else console.log(`Static checks passed: ${node.length + page.length} files.`);
