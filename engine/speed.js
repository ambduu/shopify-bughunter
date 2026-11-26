// shopify-bughunter — "why is my Shopify store slow?"
// Runs Google PageSpeed Insights and translates the Lighthouse audits into
// Shopify-specific causes: which apps, which theme files, what to change.
'use strict';

const PSI = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';

// domain / path fragment → who owns it
const OWNERS = [
  [/judge\.me|judgeme/i, 'Judge.me reviews', 'app'],
  [/loox\.io/i, 'Loox reviews', 'app'],
  [/yotpo/i, 'Yotpo', 'app'],
  [/stamped\.io/i, 'Stamped reviews', 'app'],
  [/okendo/i, 'Okendo reviews', 'app'],
  [/klaviyo/i, 'Klaviyo', 'app'],
  [/privy/i, 'Privy popups', 'app'],
  [/omnisend/i, 'Omnisend', 'app'],
  [/attn\.tv|attentive/i, 'Attentive SMS', 'app'],
  [/postscript/i, 'Postscript SMS', 'app'],
  [/pagefly/i, 'PageFly page builder', 'app'],
  [/gempages/i, 'GemPages page builder', 'app'],
  [/shogun/i, 'Shogun page builder', 'app'],
  [/vitals/i, 'Vitals', 'app'],
  [/rebuy/i, 'Rebuy upsells', 'app'],
  [/boost-?commerce|boostcommerce/i, 'Boost filter & search', 'app'],
  [/searchanise/i, 'Searchanise search', 'app'],
  [/klevu/i, 'Klevu search', 'app'],
  [/smile\.io|smile-io/i, 'Smile.io loyalty', 'app'],
  [/rechargeapps|recharge/i, 'ReCharge subscriptions', 'app'],
  [/swym/i, 'Swym wishlist', 'app'],
  [/tidio/i, 'Tidio chat', 'app'],
  [/gorgias/i, 'Gorgias chat', 'app'],
  [/intercom/i, 'Intercom chat', 'app'],
  [/zdassets|zendesk/i, 'Zendesk chat', 'app'],
  [/trustpilot/i, 'Trustpilot widget', 'app'],
  [/klarna/i, 'Klarna messaging', 'app'],
  [/afterpay|clearpay/i, 'Afterpay messaging', 'app'],
  [/sezzle/i, 'Sezzle messaging', 'app'],
  [/hotjar/i, 'Hotjar', 'tracking'],
  [/clarity\.ms/i, 'Microsoft Clarity', 'tracking'],
  [/googletagmanager|google-analytics|gtag/i, 'Google Tag Manager / Analytics', 'tracking'],
  [/googleadservices|doubleclick|googlesyndication/i, 'Google Ads', 'tracking'],
  [/connect\.facebook\.net|facebook/i, 'Meta (Facebook) Pixel', 'tracking'],
  [/tiktok/i, 'TikTok Pixel', 'tracking'],
  [/pinimg|pinterest/i, 'Pinterest tag', 'tracking'],
  [/snapchat|sc-static/i, 'Snap Pixel', 'tracking'],
  [/youtube|ytimg/i, 'YouTube embed', 'embed'],
  [/vimeo/i, 'Vimeo embed', 'embed'],
  [/instagram|cdninstagram/i, 'Instagram feed', 'embed'],
  [/fonts\.googleapis|fonts\.gstatic/i, 'Google Fonts', 'fonts'],
  [/fontawesome/i, 'Font Awesome', 'fonts'],
  [/jquery/i, 'jQuery', 'library'],
];

function ownerOf(url) {
  if (!url) return { name: 'Unknown', kind: 'other' };
  let u;
  try { u = new URL(url); } catch { return { name: url.slice(0, 40), kind: 'other' }; }
  const full = u.host + u.pathname;
  if (/cdn\.shopify\.com\/extensions\//.test(full)) {
    const file = u.pathname.split('/').pop();
    const known = OWNERS.find(([re]) => re.test(full));
    return { name: known ? known[1] : `App embed (${file})`, kind: 'app' };
  }
  for (const [re, name, kind] of OWNERS) if (re.test(full)) return { name, kind };
  if (/cdn\.shopify\.com\/shopifycloud|shop\.app|shopify\.com\/shopifycloud/.test(full)) return { name: 'Shopify platform (Shop Pay, checkout, analytics)', kind: 'shopify' };
  if (/\/cdn\/shop\/t\/\d+\/assets\/|cdn\.shopify\.com\/s\/files\/.+\/t\/\d+\/assets\//.test(full)) return { name: `Theme: ${u.pathname.split('/').pop()}`, kind: 'theme' };
  if (/\/cdn\/shop\/files\/|\/cdn\/shop\/products\/|cdn\.shopify\.com\/s\/files\//.test(full)) return { name: 'Store images / files', kind: 'media' };
  if (/\/apps\//.test(u.pathname)) return { name: `App proxy (${u.pathname.split('/')[2]})`, kind: 'app' };
  return { name: u.host.replace(/^www\./, ''), kind: 'third-party' };
}

const ms = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
const kb = (v) => (v >= 1024 * 1024 ? `${(v / 1024 / 1024).toFixed(1)} MB` : `${Math.round(v / 1024)} KB`);

function audit(lh, ...ids) {
  for (const id of ids) if (lh.audits && lh.audits[id]) return lh.audits[id];
  return null;
}
const items = (a) => (a && a.details && Array.isArray(a.details.items) ? a.details.items : []);

// --- analyze a PSI v5 JSON response ------------------------------------------------
function analyzePSI(json) {
  // Accept a PageSpeed Insights v5 response or a raw Lighthouse JSON report (npx lighthouse --output=json)
  const lh = json.lighthouseResult || (json.audits && json.categories ? json : null);
  if (!lh) throw new Error('Not a PageSpeed Insights or Lighthouse JSON report');
  const perf = lh.categories && lh.categories.performance;
  const val = (id) => { const a = audit(lh, id); return a ? a.numericValue : null; };

  const metrics = {
    score: perf ? Math.round(perf.score * 100) : null,
    lcp: val('largest-contentful-paint'),
    fcp: val('first-contentful-paint'),
    tbt: val('total-blocking-time'),
    cls: val('cumulative-layout-shift'),
    si: val('speed-index'),
    ttfb: val('server-response-time'),
  };

  const field = {};
  const le = json.loadingExperience;
  if (le && le.metrics && Object.keys(le.metrics).length) {
    const m = le.metrics;
    const pick = (k) => (m[k] ? { p75: m[k].percentile, category: m[k].category } : null);
    field.overall = le.overall_category;
    field.lcp = pick('LARGEST_CONTENTFUL_PAINT_MS');
    field.inp = pick('INTERACTION_TO_NEXT_PAINT');
    field.cls = pick('CUMULATIVE_LAYOUT_SHIFT_SCORE');
    field.ttfb = pick('EXPERIMENTAL_TIME_TO_FIRST_BYTE');
  }

  const reasons = [];

  // 1. third-party & app JavaScript (main-thread blocking)
  const byOwner = new Map();
  const bump = (url, fields) => {
    const o = ownerOf(url);
    const cur = byOwner.get(o.name) || { name: o.name, kind: o.kind, bytes: 0, mainThread: 0, blocking: 0, urls: new Set() };
    cur.bytes += fields.bytes || 0;
    cur.mainThread += fields.mainThread || 0;
    cur.blocking += fields.blocking || 0;
    if (url) cur.urls.add(url);
    byOwner.set(o.name, cur);
  };
  for (const it of items(audit(lh, 'bootup-time'))) bump(it.url, { mainThread: it.total || 0 });
  for (const it of items(audit(lh, 'network-requests'))) bump(it.url, { bytes: it.transferSize || 0 });
  for (const it of items(audit(lh, 'third-party-summary', 'third-parties-insight'))) {
    const url = it.entity && (it.entity.url || '');
    if (it.subItems && it.subItems.items) for (const s of it.subItems.items) bump(s.url, { blocking: s.blockingTime || 0 });
    else bump(url, { blocking: it.blockingTime || 0 });
  }
  const owners = [...byOwner.values()];
  const appish = owners.filter((o) => ['app', 'tracking', 'embed', 'third-party', 'library'].includes(o.kind))
    .sort((a, b) => (b.mainThread + b.blocking * 2) - (a.mainThread + a.blocking * 2));
  const appTime = appish.reduce((s, o) => s + o.mainThread, 0);
  if (appish.length && (appTime > 300 || (metrics.tbt || 0) > 200)) {
    reasons.push({
      key: 'apps', impact: appTime + (metrics.tbt || 0),
      title: `Apps and tracking scripts are using ${ms(appTime)} of main-thread time`,
      evidence: appish.filter((o) => o.mainThread > 0 || o.blocking > 0).slice(0, 8).map((o) => `${o.name} [${o.kind}] — ${ms(o.mainThread)} CPU${o.blocking ? `, ${ms(o.blocking)} blocking` : ''}${o.bytes ? `, ${kb(o.bytes)}` : ''}`),
      fix: [
        'Uninstall apps you don\'t actively use — then check the theme for leftover code (`shopify-bughunter scan`).',
        'Turn off app embeds you don\'t need: Online Store → Themes → Customize → App embeds.',
        'Load chat widgets, review carousels and popups only after interaction or on the pages that need them.',
        'Move marketing pixels to Shopify Customer Events (web pixels run sandboxed, off the main thread) instead of theme code or GTM.',
      ],
    });
  }

  // 2. render-blocking resources
  const rb = items(audit(lh, 'render-blocking-resources', 'render-blocking-insight'));
  const rbSaving = audit(lh, 'render-blocking-resources')?.details?.overallSavingsMs ?? rb.reduce((s, i) => s + (i.wastedMs || 0), 0);
  if (rb.length) {
    reasons.push({
      key: 'render-blocking', impact: rbSaving || rb.length * 150,
      title: `${rb.length} render-blocking file${rb.length > 1 ? 's' : ''} delay first paint${rbSaving ? ` by ~${ms(rbSaving)}` : ''}`,
      evidence: rb.slice(0, 8).map((i) => `${ownerOf(i.url).name} — ${shortUrl(i.url)}${i.wastedMs ? ` (${ms(i.wastedMs)})` : ''}`),
      fix: [
        'Add `defer` to `<script src>` tags in layout/theme.liquid and snippets.',
        'Inline the critical CSS for above-the-fold content; load the rest with `media="print" onload="this.media=\'all\'"`.',
        'Use Shopify-hosted fonts (font_picker / font_face) with `font-display: swap` instead of Google Fonts links.',
      ],
    });
  }

  // 3. LCP element
  const lcpEl = audit(lh, 'largest-contentful-paint-element', 'lcp-discovery-insight', 'lcp-phases-insight');
  const lcpNode = findNode(lcpEl);
  const lazyLcp = audit(lh, 'lcp-lazy-loaded');
  const lcpIsLazy = (lazyLcp && lazyLcp.score === 0) || (lcpNode && /loading=["']lazy/.test(lcpNode.snippet || ''));
  if (metrics.lcp && metrics.lcp > 2500) {
    const fix = [];
    if (lcpIsLazy) fix.push('The LCP image is lazy-loaded. In the hero/slideshow section, set `loading: \'eager\'` and `fetchpriority: \'high\'` on the first image only: `{{ image | image_url: width: 1600 | image_tag: loading: \'eager\', fetchpriority: \'high\', widths: \'600, 1000, 1600\' }}`.');
    fix.push('Make the first slide a static image — slideshows/sliders that init with JS delay LCP.');
    fix.push('Keep the hero image under ~200 KB: upload ≤ 2000 px wide, let image_url pick the size with `widths` + `sizes`.');
    fix.push('Avoid putting the hero text inside an app/page-builder block that renders client-side.');
    reasons.push({
      key: 'lcp', impact: metrics.lcp - 2500 + (lcpIsLazy ? 800 : 0),
      title: `Largest Contentful Paint is ${ms(metrics.lcp)} (good is under 2.5 s)${lcpIsLazy ? ' — and the LCP image is lazy-loaded' : ''}`,
      evidence: lcpNode ? [`LCP element: ${lcpNode.nodeLabel || ''} ${lcpNode.snippet ? '`' + lcpNode.snippet.slice(0, 140) + '`' : ''}`.trim()] : [],
      fix,
    });
  }

  // 4. images
  let imgWaste = 0;
  const imgItems = [];
  for (const id of ['uses-responsive-images', 'modern-image-formats', 'uses-optimized-images', 'offscreen-images', 'image-delivery-insight']) {
    for (const it of items(audit(lh, id))) {
      imgWaste += it.wastedBytes || 0;
      imgItems.push({ id, url: it.url, wasted: it.wastedBytes || 0 });
    }
  }
  if (imgWaste > 150 * 1024) {
    const top = new Map();
    for (const i of imgItems) top.set(i.url, (top.get(i.url) || 0) + i.wasted);
    reasons.push({
      key: 'images', impact: imgWaste / 1000,
      title: `Images could be ~${kb(imgWaste)} smaller`,
      evidence: [...top.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([u, w]) => `${shortUrl(u)} — save ${kb(w)}`),
      fix: [
        'Replace `img_url` / raw `<img src>` with `image_url: width: …` + `image_tag: widths: …, sizes: …` so phones get small files (Shopify serves WebP/AVIF automatically).',
        'Lazy-load images below the fold (`loading: \'lazy\'`) — but never the first/hero image.',
        'Don\'t use `image_url` without a width — that serves the original upload.',
        'Swap GIF banners for MP4 video or static images.',
      ],
    });
  }

  // 5. unused JS
  const uj = items(audit(lh, 'unused-javascript'));
  const ujBytes = uj.reduce((s, i) => s + (i.wastedBytes || 0), 0);
  if (ujBytes > 100 * 1024) {
    reasons.push({
      key: 'unused-js', impact: ujBytes / 300,
      title: `${kb(ujBytes)} of JavaScript is downloaded but never used`,
      evidence: uj.slice(0, 6).map((i) => `${ownerOf(i.url).name} — ${kb(i.wastedBytes)} unused`),
      fix: [
        'Load app/feature scripts only on the templates that use them (e.g. `{% if template.name == \'product\' %}`).',
        'Remove leftover libraries (jQuery, sliders, animation libraries) the theme no longer uses.',
      ],
    });
  }

  // 6. server response (Liquid render time)
  if (metrics.ttfb && metrics.ttfb > 600) {
    reasons.push({
      key: 'ttfb', impact: metrics.ttfb - 600,
      title: `Server response took ${ms(metrics.ttfb)} — the theme's Liquid is slow to render`,
      evidence: [],
      fix: [
        'Profile with the Shopify Theme Inspector for Chrome to find slow Liquid.',
        'Avoid nested `for` loops over `collections`/`all_products`, and huge `limit`s in collection grids.',
        'Paginate collections (≤ 24–48 products) and cut the number of sections on the homepage.',
        'Large mega menus that loop over every collection are a common cause.',
      ],
    });
  }

  // 7. DOM size
  const dom = audit(lh, 'dom-size', 'dom-size-insight');
  if (dom && dom.numericValue > 1500) {
    reasons.push({
      key: 'dom', impact: (dom.numericValue - 1500) / 4,
      title: `Page has ${Math.round(dom.numericValue)} DOM elements (aim for under 1,500)`,
      evidence: [],
      fix: ['Trim the mega menu (render submenus on hover or keep them shallow).', 'Show fewer products per collection page; remove hidden duplicate mobile/desktop markup.', 'Remove sections that are hidden with "disable" or CSS but still render.'],
    });
  }

  // 8. CLS
  if (metrics.cls != null && metrics.cls > 0.1) {
    const shifts = items(audit(lh, 'layout-shift-elements', 'layout-shifts', 'cls-culprits-insight'));
    reasons.push({
      key: 'cls', impact: metrics.cls * 3000,
      title: `Layout shifts (CLS ${metrics.cls.toFixed(2)}, good is under 0.1)`,
      evidence: shifts.slice(0, 5).map((s) => (s.node && (s.node.nodeLabel || s.node.snippet)) || '').filter(Boolean).map((t) => `Shifting: ${t.slice(0, 120)}`),
      fix: [
        'Give every image width/height (image_tag does this) or an aspect-ratio box.',
        'Reserve space for app widgets that load late (reviews stars, BNPL messaging, announcement bars): `min-height` on their container.',
        'Don\'t inject banners/popups above existing content after load.',
        'Use `font-display: swap` with a size-matched fallback font.',
      ],
    });
  }

  // 9. too many requests / page weight
  const weight = audit(lh, 'total-byte-weight');
  if (weight && weight.numericValue > 4 * 1024 * 1024) {
    reasons.push({
      key: 'weight', impact: weight.numericValue / 8000,
      title: `Page weighs ${kb(weight.numericValue)} (aim for under ~2–3 MB on mobile)`,
      evidence: owners.filter((o) => o.bytes > 0).sort((a, b) => b.bytes - a.bytes).slice(0, 6).map((o) => `${o.name} — ${kb(o.bytes)}`),
      fix: ['Compress hero videos (or use a poster image on mobile).', 'Fix the image and unused-JS items above — they are most of the weight.'],
    });
  }

  reasons.sort((a, b) => b.impact - a.impact);

  return {
    url: lh.finalDisplayedUrl || lh.finalUrl || json.id,
    strategy: (lh.configSettings && lh.configSettings.formFactor) || 'mobile',
    fetchedAt: lh.fetchTime,
    lighthouseVersion: lh.lighthouseVersion,
    metrics,
    field,
    reasons,
    owners: owners.sort((a, b) => b.mainThread - a.mainThread).slice(0, 15).map((o) => ({ ...o, urls: [...o.urls].slice(0, 5) })),
  };
}

function findNode(a) {
  if (!a || !a.details) return null;
  const stack = [a.details];
  while (stack.length) {
    const x = stack.pop();
    if (!x || typeof x !== 'object') continue;
    if (x.type === 'node' && (x.snippet || x.nodeLabel)) return x;
    if (x.node && x.node.type === 'node') return x.node;
    for (const v of Object.values(x)) if (v && typeof v === 'object') stack.push(v);
  }
  return null;
}

function shortUrl(u) {
  try {
    const x = new URL(u);
    const p = x.pathname.length > 60 ? '…' + x.pathname.slice(-58) : x.pathname;
    return x.host.replace(/^www\./, '') + p;
  } catch { return String(u).slice(0, 80); }
}

async function runPSI(url, { strategy = 'mobile', key = process.env.PSI_API_KEY } = {}) {
  if (!/^https?:\/\//.test(url)) url = 'https://' + url;
  const q = new URLSearchParams({ url, strategy, category: 'performance' });
  if (key) q.set('key', key);
  const res = await fetch(`${PSI}?${q}`);
  const json = await res.json();
  if (!res.ok) {
    const msg = json.error && json.error.message ? json.error.message : res.statusText;
    throw new Error(`PageSpeed Insights error (${res.status}): ${msg}${res.status === 429 ? ' — add a free API key with --key or PSI_API_KEY' : ''}`);
  }
  return json;
}

module.exports = { analyzePSI, runPSI, ownerOf, ms, kb };
