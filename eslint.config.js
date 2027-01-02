'use strict';
// ESLint without plugins: rules that find mistakes, not style. Run it with: npm run lint
const fs = require('node:fs');
const path = require('node:path');

const on = names => Object.fromEntries(names.split(' ').map(n => [n, 'readonly']));
const node = on('require module exports __dirname __filename process console Buffer URL setTimeout clearTimeout setInterval clearInterval setImmediate fetch');
const browser = on('window document location navigator localStorage sessionStorage history matchMedia performance console fetch EventSource Notification AudioContext IntersectionObserver ResizeObserver NodeFilter THREE Node requestAnimationFrame setTimeout clearTimeout setInterval clearInterval module innerWidth innerHeight devicePixelRatio URL addEventListener CSS getComputedStyle getSelection self');

// The page's scripts share one set of names, so what each file declares at the top is known to the others.
const dir = path.join(__dirname, 'web/js');
const shared = {};
for (const f of fs.readdirSync(dir)) {
  const text = fs.readFileSync(path.join(dir, f), 'utf8');
  for (const [, name] of text.matchAll(/^(?:async )?function ([\w$]+)/gm)) shared[name] = 'writable';
  for (const [, rest] of text.matchAll(/^(?:const|let) ?(.*)$/gm)) for (const [, name] of rest.matchAll(/(?:^|[,{\s])([\w$]+)(?=\s*[=,;}]|$)/g)) shared[name] = 'writable';
}

const rules = {
  'constructor-super': 2, 'for-direction': 2, 'getter-return': 2, 'no-async-promise-executor': 2, 'no-case-declarations': 2, 'no-class-assign': 2, 'no-compare-neg-zero': 2,
  'no-cond-assign': 2, 'no-const-assign': 2, 'no-constant-binary-expression': 2, 'no-constant-condition': 2, 'no-debugger': 2, 'no-dupe-args': 2, 'no-dupe-class-members': 2,
  'no-dupe-else-if': 2, 'no-dupe-keys': 2, 'no-duplicate-case': 2, 'no-eval': 2, 'no-ex-assign': 2, 'no-fallthrough': 2, 'no-func-assign': 2, 'no-implied-eval': 2, 'no-import-assign': 2,
  'no-invalid-regexp': 2, 'no-loss-of-precision': 2, 'no-new-func': 2, 'no-obj-calls': 2, 'no-octal': 2, 'no-self-assign': 2, 'no-self-compare': 2, 'no-setter-return': 2, 'no-sparse-arrays': 2,
  'no-this-before-super': 2, 'no-undef': 2, 'no-unreachable': 2, 'no-unsafe-finally': 2, 'no-unsafe-negation': 2, 'no-unused-labels': 2, 'no-useless-escape': 2,
  'no-unused-vars': [2, { args: 'none', caughtErrors: 'none' }], 'no-var': 2, 'use-isnan': 2, 'valid-typeof': 2
};

module.exports = [
  { ignores: ['web/vendor/**', 'node_modules/**', 'diagnostics/**'] },
  { files: ['**/*.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'commonjs', globals: node }, rules },
  { files: ['web/js/*.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'script', globals: { ...browser, ...shared } }, rules: { ...rules, 'no-unused-vars': [2, { vars: 'local', args: 'none', caughtErrors: 'none' }] } },
  // The browser test also holds functions that run inside the page.
  { files: ['tools/*.mjs'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...browser, ...shared, ...node } }, rules }
];
