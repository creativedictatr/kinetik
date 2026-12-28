// The rules for `npm run lint`: only mistakes, nothing about style. ESLint is not a dependency of this repository; the
// command fetches the version named in package.json.
const browser = ['window', 'document', 'location', 'innerWidth', 'innerHeight', 'scrollX', 'scrollY', 'scrollTo', 'getComputedStyle', 'matchMedia', 'requestAnimationFrame',
  'cancelAnimationFrame', 'NodeFilter', 'Node', 'DOMMatrix', 'MutationObserver', 'IntersectionObserver', 'ResizeObserver', 'MouseEvent', 'PointerEvent', 'Event', 'Image',
  'OffscreenCanvas', 'createImageBitmap', 'getSelection', 'CSS'];
const names = (...lists) => Object.fromEntries(lists.flat().map(name => [name, 'readonly']));
const errors = list => Object.fromEntries(list.map(rule => [rule, 'error']));

const mistakes = {
  ...errors(['constructor-super', 'for-direction', 'getter-return', 'no-async-promise-executor', 'no-class-assign', 'no-compare-neg-zero', 'no-const-assign',
    'no-constant-binary-expression', 'no-debugger', 'no-delete-var', 'no-dupe-args', 'no-dupe-class-members', 'no-dupe-else-if', 'no-dupe-keys', 'no-duplicate-case', 'no-empty-character-class',
    'no-empty-pattern', 'no-ex-assign', 'no-fallthrough', 'no-func-assign', 'no-global-assign', 'no-import-assign', 'no-invalid-regexp', 'no-irregular-whitespace', 'no-loss-of-precision',
    'no-redeclare', 'no-self-assign', 'no-self-compare', 'no-setter-return', 'no-shadow-restricted-names', 'no-sparse-arrays', 'no-this-before-super', 'no-undef',
    'no-unexpected-multiline', 'no-unmodified-loop-condition', 'no-unreachable', 'no-unsafe-finally', 'no-unsafe-negation', 'no-unsafe-optional-chaining', 'no-unused-labels',
    'no-unused-private-class-members', 'no-useless-backreference', 'require-yield', 'use-isnan', 'valid-typeof']),
  'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none' }],
  eqeqeq: ['error', 'always', { null: 'ignore' }],
};
// What SECURITY.md promises: nothing is loaded, sent or stored, and no text becomes HTML or code.
const promises = {
  'no-eval': 'error', 'no-implied-eval': 'error', 'no-new-func': 'error',
  'no-restricted-syntax': ['error', { selector: 'MemberExpression[property.name=/^(innerHTML|outerHTML|insertAdjacentHTML|setHTMLUnsafe|createContextualFragment|fetch|sendBeacon|XMLHttpRequest|WebSocket|EventSource|localStorage|sessionStorage|indexedDB|cookie)$/]', message: 'SECURITY.md promises that the library does not do this.' }],
};

export default [
  { ignores: ['node_modules/', 'dist/', '.work/'] },
  {
    // ES5: a browser that cannot read one word of the file would run none of it
    files: ['plugins/**/*.js'],
    languageOptions: { ecmaVersion: 5, sourceType: 'script', globals: names(browser, ['console', 'performance', 'setTimeout', 'clearTimeout', 'Intl', 'Set', 'WeakMap', 'WeakSet']) },
    rules: { ...mistakes, ...promises },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { ecmaVersion: 2025, sourceType: 'module', globals: names(['console', 'process', 'Buffer', 'URL', 'performance', 'setTimeout', 'clearTimeout']) },
    rules: mistakes,
  },
  {
    // the tests hand functions to the page and use names that live there; a wrong name fails the test it is in
    files: ['tests/**/*.mjs'],
    rules: { 'no-undef': 'off' },
  },
];
