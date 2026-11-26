// Minimal test runner — node tests/run.js
'use strict';
const assert = require('assert');
const path = require('path');
const { scanTheme } = require('../engine/scan');
const { analyzePSI, ownerOf } = require('../engine/speed');

// The fake token is assembled at runtime so the repo itself never contains a token-shaped string.
const fs = require('fs');
fs.mkdirSync(path.join(__dirname, 'fixtures/buggy-theme/assets'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'fixtures/buggy-theme/assets/custom.js'),
  `fetch('/admin/api/2024-01/orders.json',{headers:{'X-Shopify-Access-Token':'${'shp' + 'at_' + '0123456789abcdef'.repeat(2)}'}}); debugger;\n`);

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('  ✓', name); };

const r = scanTheme(path.join(__dirname, 'fixtures/buggy-theme'));
const ids = new Set(r.findings.map((f) => f.id));
test('finds leaked Admin API token', () => assert(ids.has('secret-in-theme')));
test('finds unescaped search.terms', () => assert(r.findings.some((f) => f.id === 'unescaped-user-input' && f.title.includes('search.terms'))));
test('ignores escaped search.terms', () => assert.strictEqual(r.findings.filter((f) => f.id === 'unescaped-user-input').length, 1));
test('finds missing app snippet', () => assert(r.findings.some((f) => f.id === 'missing-snippet' && f.title.includes('Judge.me'))));
test('finds invalid schema JSON', () => assert(ids.has('invalid-schema-json')));
test('finds range default off-step', () => assert(ids.has('range-default-invalid')));
test('finds render-blocking script', () => assert(ids.has('render-blocking-script')));
test('finds deprecated img_url', () => assert(ids.has('deprecated-img-url')));
test('finds missing SEO tags', () => assert(ids.has('missing-title') && ids.has('missing-canonical')));
test('flags PageFly leftover', () => assert(ids.has('app-leftover')));
test('score is bounded', () => assert(r.score >= 0 && r.score <= 100));

const s = analyzePSI(require('./fixtures/psi-sample.json'));
test('reads metrics', () => assert.strictEqual(s.metrics.score, 34));
test('detects lazy-loaded LCP image', () => assert(s.reasons.find((x) => x.key === 'lcp').title.includes('lazy-loaded')));
test('names Judge.me as an app cost', () => assert(s.reasons.find((x) => x.key === 'apps').evidence[0].includes('Judge.me')));
test('LCP ranks first', () => assert.strictEqual(s.reasons[0].key, 'lcp'));
test('classifies theme assets', () => assert.strictEqual(ownerOf('https://x.myshopify.com/cdn/shop/t/3/assets/global.js').kind, 'theme'));
test('classifies Shopify platform', () => assert.strictEqual(ownerOf('https://cdn.shopify.com/shopifycloud/shop-js/client.js').kind, 'shopify'));
test('accepts raw Lighthouse JSON', () => assert.strictEqual(analyzePSI(require('./fixtures/psi-sample.json').lighthouseResult).metrics.score, 34));

console.log(`\n${passed} tests passed`);
