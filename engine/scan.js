// shopify-bughunter — deterministic theme scanner.
// Walks a Shopify theme folder and reports bugs by class. Zero dependencies.
'use strict';

const fs = require('fs');
const path = require('path');

const SEVERITY = { critical: 15, high: 8, medium: 3, low: 1, info: 0 };
const SEV_ORDER = ['critical', 'high', 'medium', 'low', 'info'];

// Known app snippet / asset name fragments → app name. Used to flag leftovers
// from uninstalled apps (very common cause of slow stores and Liquid errors).
const KNOWN_APPS = {
  judgeme: 'Judge.me', 'judge-me': 'Judge.me', loox: 'Loox', yotpo: 'Yotpo', stamped: 'Stamped',
  pagefly: 'PageFly', shogun: 'Shogun', gempages: 'GemPages', gem_: 'GemPages', zipify: 'Zipify',
  vitals: 'Vitals', 'bold-': 'Bold', bold_: 'Bold', privy: 'Privy', klaviyo: 'Klaviyo', omnisend: 'Omnisend',
  sufio: 'Sufio', 'globo-': 'Globo', globo_: 'Globo', 'ultimate-': 'Ultimate apps', booster: 'Booster',
  rivyo: 'Rivyo', 'ali-reviews': 'Ali Reviews', alireviews: 'Ali Reviews', 'smile-': 'Smile.io', swym: 'Swym Wishlist',
  wishlist: 'Wishlist app', recharge: 'ReCharge', 'best-currency': 'Best Currency Converter',
  hextom: 'Hextom', tidio: 'Tidio', gorgias: 'Gorgias', okendo: 'Okendo', 'trust-badge': 'Trust badge app',
  'sticky-cart': 'Sticky cart app', 'pre-order': 'Pre-order app', instafeed: 'Instafeed', 'shopify-review': 'Product Reviews (retired)',
 
};

const SECRET_PATTERNS = [
  [/shpat_[a-f0-9]{32}/i, 'Shopify Admin API access token (shpat_)'],
  [/shpca_[a-f0-9]{32}/i, 'Shopify custom app access token (shpca_)'],
  [/shppa_[a-f0-9]{32}/i, 'Shopify private app password (shppa_)'],
  [/shpss_[a-f0-9]{32}/i, 'Shopify shared secret (shpss_)'],
  [/sk_live_[0-9a-zA-Z]{20,}/, 'Stripe live secret key'],
  [/AKIA[0-9A-Z]{16}/, 'AWS access key ID'],
  [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'Private key'],
  [/xox[baprs]-[0-9A-Za-z-]{10,}/, 'Slack token'],
  [/AIza[0-9A-Za-z_-]{35}/, 'Google API key (check it is restricted)'],
  [/X-Shopify-Access-Token['"]?\s*[:=,]/i, 'Admin API call with access token header in theme code'],
];

// Values a visitor can control. Printed without a safe filter they can enable XSS.
const TAINTED = /\{\{-?\s*((?:search\.terms|cart\.note|cart\.attributes\[[^\]]+\]|customer\.(?:first_name|last_name|name|note|tags)|form\.(?:email|body|first_name|last_name|name|note)|line_item\.properties\[[^\]]+\]|property\.last|current_tags)(?:\s*\|\s*[^}]*)?)\s*-?\}\}/g;
// Shopify HTML-escapes these in most contexts, so missing escapes are defence-in-depth (low), not a confirmed XSS.
const LOWER_RISK = /^(form\.|cart\.note|current_tags)/;
// Line item properties are typed by the buyer into their own cart (self-XSS unless shared/admin-rendered).
const SELF_ONLY = /^(property\.last|line_item\.properties)/;
const SAFE_FILTERS = /\|\s*(escape|escape_once|json|url_encode|url_escape|strip_html|highlight|size|handleize|money|default_errors)\b/;

function walk(dir, root = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, root, out);
    else out.push({ full, rel: path.relative(root, full).split(path.sep).join('/') });
  }
  return out;
}

function lineOf(text, index) {
  let n = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

function snippetAt(text, index) {
  const start = text.lastIndexOf('\n', index) + 1;
  const end = text.indexOf('\n', index);
  return text.slice(start, end === -1 ? undefined : end).trim().slice(0, 160);
}

function scanTheme(themeDir) {
  const root = path.resolve(themeDir);
  if (!fs.existsSync(root)) throw new Error(`Folder not found: ${root}`);
  const files = walk(root);
  const byRel = new Map(files.map((f) => [f.rel, f]));
  const isTheme = ['layout/theme.liquid', 'config/settings_schema.json'].some((p) => byRel.has(p))
    || files.some((f) => f.rel.startsWith('sections/'));
  if (!isTheme) throw new Error(`${root} doesn't look like a Shopify theme (no layout/, sections/ or config/).`);

  const findings = [];
  const add = (f) => findings.push(f);
  const read = (f) => { try { return fs.readFileSync(f.full, 'utf8'); } catch { return ''; } };

  const liquidFiles = files.filter((f) => f.rel.endsWith('.liquid'));
  const textFiles = files.filter((f) => /\.(liquid|js|json|css|scss)$/.test(f.rel) && fs.statSync(f.full).size < 3_000_000);
  const contents = new Map(textFiles.map((f) => [f.rel, read(f)]));

  // --- secrets ----------------------------------------------------------------
  for (const [rel, text] of contents) {
    for (const [re, label] of SECRET_PATTERNS) {
      const m = re.exec(text);
      if (!m) continue;
      add({
        id: 'secret-in-theme', category: 'security', severity: label.startsWith('Google') ? 'medium' : 'critical',
        file: rel, line: lineOf(text, m.index),
        title: `${label} committed in theme code`,
        detail: 'Theme files are public: anything in assets/ is downloadable, and Liquid output reaches the browser. A leaked Admin token gives full store access.',
        fix: 'Revoke/rotate the credential now in Shopify admin (Apps → Develop apps) or the provider dashboard, then remove it from the theme. Call privileged APIs from an app backend or app proxy, never from the theme.',
      });
    }
  }

  // --- liquid-level checks ------------------------------------------------------
  const renderRefs = new Map(); // snippet name → [{rel,line}]
  for (const f of liquidFiles) {
    const text = contents.get(f.rel) || read(f);

    // XSS: tainted output without a safe filter
    TAINTED.lastIndex = 0;
    let m;
    while ((m = TAINTED.exec(text))) {
      if (SAFE_FILTERS.test(m[1])) continue;
      add({
        id: 'unescaped-user-input', category: 'security', severity: LOWER_RISK.test(m[1].trim()) ? 'low' : SELF_ONLY.test(m[1].trim()) ? 'medium' : 'high', file: f.rel, line: lineOf(text, m.index),
        title: `Visitor-controlled value printed without escaping: ${m[1].split('|')[0].trim()}`,
        detail: `\`${m[0]}\` outputs input a visitor controls (search box, cart note, form field, URL). Without escaping it can inject HTML/JS (XSS).`,
        fix: `Add the escape filter: \`{{ ${m[1].trim()} | escape }}\` (or \`| json\` inside <script>).`,
      });
    }

    // render / include of missing snippets
    const rre = /\{%-?\s*(render|include)\s+['"]([^'"]+)['"]/g;
    while ((m = rre.exec(text))) {
      const name = m[2];
      const list = renderRefs.get(name) || [];
      list.push({ rel: f.rel, line: lineOf(text, m.index) });
      renderRefs.set(name, list);
      if (!byRel.has(`snippets/${name}.liquid`)) {
        const app = appFor(name);
        add({
          id: 'missing-snippet', category: 'liquid', severity: 'high', file: f.rel, line: lineOf(text, m.index),
          title: `Renders missing snippet '${name}'${app ? ` (looks like ${app})` : ''}`,
          detail: `snippets/${name}.liquid doesn't exist, so the storefront shows "Liquid error: Could not find asset snippets/${name}.liquid".${app ? ' Usually left behind when the app was uninstalled.' : ''}`,
          fix: `Remove the \`{% ${m[1]} '${name}' %}\` tag${app ? `, or reinstall ${app} if you still use it` : ', or restore the snippet'}.`,
        });
      }
      if (m[1] === 'include') {
        add({
          id: 'deprecated-include', category: 'liquid', severity: 'low', file: f.rel, line: lineOf(text, m.index),
          title: `Deprecated {% include '${name}' %}`,
          detail: '`include` is deprecated and slower than `render` (it leaks variable scope and can\'t be cached as well).',
          fix: `Replace with \`{% render '${name}' %}\` and pass any variables the snippet needs explicitly.`,
        });
      }
    }

    // deprecated img_url
    const imgUrl = /\|\s*img_url\s*:/g;
    while ((m = imgUrl.exec(text))) {
      add({
        id: 'deprecated-img-url', category: 'performance', severity: 'medium', file: f.rel, line: lineOf(text, m.index),
        title: 'Deprecated img_url filter',
        detail: '`img_url` is deprecated. `image_url` + `image_tag` gives responsive srcset, width/height (no layout shift) and modern formats.',
        fix: "Use `{{ image | image_url: width: 1200 | image_tag: widths: '400, 800, 1200', loading: 'lazy' }}`.",
      });
    }

    // image_url without width/height → full-size image
    const iu = /\|\s*image_url(?!\s*:\s*[^|}]*\b(?:width|height)\s*:)\s*(?=[|}%])/g;
    while ((m = iu.exec(text))) {
      const after = text.slice(m.index, m.index + 160);
      if (/^[^}]*\}\}\s*\{\{[^}]*width\s*\}\}w/.test(after)) continue; // largest srcset entry — intentional
      if (/og:image|twitter:image/.test(snippetAt(text, m.index))) continue; // social previews want the original
      add({
        id: 'image-url-no-width', category: 'performance', severity: 'medium', file: f.rel, line: lineOf(text, m.index),
        title: 'image_url without a width — serves the full-size original',
        detail: 'Without width/height Shopify returns the original upload (often 3000px+, several MB).',
        fix: 'Add a width, e.g. `| image_url: width: 1200`, and widths/sizes on image_tag.',
      });
    }

    // raw <img> tags
    for (m of htmlTags(text, 'img')) {
      const tag = m[0];
      if (!/\balt\s*=/.test(tag)) {
        add({
          id: 'img-no-alt', category: 'accessibility', severity: 'medium', file: f.rel, line: lineOf(text, m.index),
          title: '<img> without alt attribute', detail: 'Screen readers announce the file name instead. Also hurts image SEO.',
          fix: 'Add `alt="{{ image.alt | escape }}"` (or `alt=""` if purely decorative).',
        });
      }
      if (!/\bwidth\s*=/.test(tag) || !/\bheight\s*=/.test(tag)) {
        add({
          id: 'img-no-dimensions', category: 'performance', severity: 'low', file: f.rel, line: lineOf(text, m.index),
          title: '<img> without width and height', detail: 'The browser can\'t reserve space, so content jumps when it loads (CLS).',
          fix: 'Add width/height attributes, or use image_tag which adds them automatically.',
        });
      }
    }

    // render-blocking scripts
    for (m of htmlTags(text, 'script')) {
      const tag = m[0];
      if (!/\bsrc\s*=/.test(tag)) continue;
      if (/\b(defer|async)\b/.test(tag) || /type\s*=\s*['"]module['"]/.test(tag)) continue;
      add({
        id: 'render-blocking-script', category: 'performance',
        severity: f.rel.startsWith('layout/') ? 'high' : 'medium', file: f.rel, line: lineOf(text, m.index),
        title: 'Render-blocking <script src> (no defer/async)',
        detail: `\`${tag.slice(0, 120)}\` stops the page from rendering until it downloads and runs.`,
        fix: 'Add `defer` (keeps order) or `async`. Move it out of <head> if it isn\'t needed before first paint.',
      });
    }

    // heavy libraries / extra fonts
    const heavy = /(jquery[.-]?[\d.]*(?:\.min)?\.js|cdnjs\.cloudflare\.com|code\.jquery\.com|fonts\.googleapis\.com|use\.fontawesome\.com|kit\.fontawesome\.com)/gi;
    while ((m = heavy.exec(text))) {
      const what = m[1].toLowerCase();
      const isFont = /fonts\.googleapis|fontawesome/.test(what);
      add({
        id: isFont ? 'external-fonts' : 'heavy-library', category: 'performance', severity: 'medium', file: f.rel, line: lineOf(text, m.index),
        title: isFont ? `External font/icon CSS: ${what}` : `Heavy library loaded: ${what}`,
        detail: isFont ? 'An extra third-party connection before text can render.' : 'Old themes and apps load jQuery etc. — ~30–90 KB of JS on every page, often more than once.',
        fix: isFont ? 'Use Shopify\'s font_picker + font_face (served from Shopify\'s CDN) or self-host with font-display: swap; use inline SVG icons.' : 'Check if anything still needs it; modern themes don\'t. Make sure it is loaded only once and with defer.',
      });
    }

    // a11y: focus outlines removed
    const outline = /outline\s*:\s*(?:none|0)\b/g;
    while ((m = outline.exec(text))) {
      if (/focus-visible/.test(text)) break;
      add({
        id: 'outline-removed', category: 'accessibility', severity: 'medium', file: f.rel, line: lineOf(text, m.index),
        title: 'Focus outline removed', detail: 'Keyboard users can\'t see where they are.',
        fix: 'Keep an outline for keyboard focus: `:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }`.',
      });
      break;
    }

    // clickable divs
    const divClick = /<(div|span)\b[^>]*\bonclick\s*=/gi;
    while ((m = divClick.exec(text))) {
      add({
        id: 'clickable-div', category: 'accessibility', severity: 'medium', file: f.rel, line: lineOf(text, m.index),
        title: `Clickable <${m[1]}> instead of a button`, detail: 'Not reachable with Tab and not announced as interactive.',
        fix: 'Use a real <button type="button"> (or <a href> for navigation).',
      });
    }

    // target=_blank without rel
    for (m of htmlTags(text, 'a')) {
      if (!/target\s*=\s*['"]_blank['"]/.test(m[0]) || /rel\s*=\s*['"][^'"]*noopener/.test(m[0])) continue;
      add({
        id: 'blank-no-noopener', category: 'security', severity: 'info', file: f.rel, line: lineOf(text, m.index),
        title: 'target="_blank" without rel="noopener"', detail: 'The opened page can control your tab via window.opener (tab-nabbing).',
        fix: 'Add `rel="noopener"` (and `noreferrer` if you don\'t want to pass the referrer).',
      });
    }

    // hardcoded noindex
    if (/<meta[^>]+name=['"]robots['"][^>]+noindex/i.test(text) && !/\{%-?\s*if/.test(snippetAt(text, text.search(/noindex/i)))) {
      add({
        id: 'hardcoded-noindex', category: 'seo', severity: 'high', file: f.rel, line: lineOf(text, text.search(/noindex/i)),
        title: 'Hardcoded noindex meta tag', detail: 'Tells Google not to index the page.',
        fix: 'Remove it, or wrap it in a condition (e.g. only for search or filtered collection pages).',
      });
    }
  }

  // --- layout/theme.liquid essentials ----------------------------------------------------
  const layout = contents.get('layout/theme.liquid');
  if (layout !== undefined) {
    const need = [
      [/content_for_header/, 'critical', 'missing-content-for-header', '{{ content_for_header }} is missing', 'Shopify, apps, analytics and checkout scripts are injected here. Without it the store breaks.', 'Add `{{ content_for_header }}` inside <head>.'],
      [/content_for_layout/, 'critical', 'missing-content-for-layout', '{{ content_for_layout }} is missing', 'Page content is rendered here.', 'Add `{{ content_for_layout }}` inside <main>.'],
      [/<title[\s>]/i, 'high', 'missing-title', 'No <title> tag', 'Every page needs a title for Google and browser tabs.', 'Add `<title>{{ page_title }}{% unless page_title contains shop.name %} – {{ shop.name }}{% endunless %}</title>`.'],
      [/page_description/, 'medium', 'missing-meta-description', 'No meta description', 'Google writes its own snippet, usually worse.', 'Add `{% if page_description %}<meta name="description" content="{{ page_description | escape }}">{% endif %}`.'],
      [/canonical_url/, 'medium', 'missing-canonical', 'No canonical link', 'Duplicate URLs (collections/x/products/y vs products/y) split SEO value.', 'Add `<link rel="canonical" href="{{ canonical_url }}">`.'],
      [/name=['"]viewport['"]/i, 'high', 'missing-viewport', 'No viewport meta tag', 'The store renders zoomed-out on phones.', 'Add `<meta name="viewport" content="width=device-width, initial-scale=1">`.'],
      [/<html[^>]*\blang=/i, 'low', 'missing-lang', '<html> has no lang attribute', 'Screen readers may use the wrong pronunciation.', 'Use `<html lang="{{ request.locale.iso_code }}">`.'],
    ];
    for (const [re, severity, id, title, detail, fix] of need) {
      if (!re.test(layout)) add({ id, category: id.startsWith('missing-content') ? 'liquid' : (id === 'missing-lang' ? 'accessibility' : 'seo'), severity, file: 'layout/theme.liquid', line: 1, title, detail, fix });
    }
  }

  // --- section schemas ----------------------------------------------------------------------
  for (const f of files.filter((x) => /^(sections|blocks)\/.+\.liquid$/.test(x.rel))) {
    const text = contents.get(f.rel) || '';
    const m = /\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/.exec(text);
    if (!m) continue;
    let schema;
    try { schema = JSON.parse(m[1]); } catch (e) {
      add({
        id: 'invalid-schema-json', category: 'liquid', severity: 'critical', file: f.rel, line: lineOf(text, m.index),
        title: 'Invalid {% schema %} JSON', detail: `JSON.parse failed: ${e.message}. The section can't be saved or edited.`,
        fix: 'Fix the JSON (trailing commas and unescaped quotes are the usual cause).',
      });
      continue;
    }
    const checkSettings = (settings, where) => {
      const seen = new Set();
      for (const s of settings || []) {
        if (s.id && seen.has(s.id)) {
          add({ id: 'duplicate-setting-id', category: 'liquid', severity: 'high', file: f.rel, line: lineOf(text, m.index),
            title: `Duplicate setting id '${s.id}'${where}`, detail: 'Shopify rejects the schema.', fix: 'Give each setting a unique id.' });
        }
        if (s.id) seen.add(s.id);
        if (s.type === 'range' && s.default !== undefined) {
          const bad = s.default < s.min || s.default > s.max || (s.step && Math.abs(((s.default - s.min) / s.step) - Math.round((s.default - s.min) / s.step)) > 1e-9);
          if (bad) add({ id: 'range-default-invalid', category: 'liquid', severity: 'high', file: f.rel, line: lineOf(text, m.index),
            title: `Range '${s.id}' default ${s.default} isn't on a step between ${s.min}–${s.max}${where}`,
            detail: 'Shopify refuses to save the section ("Setting default must be a step in the range").', fix: 'Change the default or the step/min.' });
          if (s.step && (s.max - s.min) / s.step > 101) add({ id: 'range-too-many-steps', category: 'liquid', severity: 'high', file: f.rel, line: lineOf(text, m.index),
            title: `Range '${s.id}' has more than 101 steps${where}`, detail: 'Shopify limits range settings to 101 steps.', fix: 'Increase the step or narrow min/max.' });
        }
      }
    };
    checkSettings(schema.settings, '');
    for (const b of schema.blocks || []) checkSettings(b.settings, ` (block '${b.type}')`);
    if (f.rel.startsWith('sections/') && !schema.presets && !(schema.enabled_on || schema.disabled_on) && !/header|footer|main-|announcement/.test(f.rel)) {
      add({ id: 'no-presets', category: 'liquid', severity: 'info', file: f.rel, line: lineOf(text, m.index),
        title: 'Section has no presets', detail: 'It won\'t appear in the theme editor\'s "Add section" list (fine if it\'s only used in a JSON template).',
        fix: 'Add `"presets": [{ "name": "…" }]` if merchants should be able to add it.' });
    }
    if ((schema.blocks || []).some((b) => b.type !== '@app' && b.type !== '@theme') && !/shopify_attributes/.test(text)) {
      add({ id: 'no-shopify-attributes', category: 'liquid', severity: 'low', file: f.rel, line: 1,
        title: 'Blocks without {{ block.shopify_attributes }}', detail: 'Clicking a block in the theme editor won\'t select it.',
        fix: 'Add `{{ block.shopify_attributes }}` to each block\'s root element.' });
    }
  }

  // --- app leftovers & unused snippets -----------------------------------------------------
  const snippetFiles = files.filter((f) => /^snippets\/.+\.liquid$/.test(f.rel));
  const allLiquid = [...contents.entries()].filter(([rel]) => rel.endsWith('.liquid') || rel.endsWith('.json')).map(([, t]) => t).join('\n');
  for (const f of snippetFiles) {
    const name = f.rel.slice('snippets/'.length, -'.liquid'.length);
    const used = renderRefs.has(name) || new RegExp(`['"]${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`).test(allLiquid);
    const app = appFor(name);
    if (app) {
      add({ id: 'app-leftover', category: 'apps', severity: used ? 'medium' : 'low', file: f.rel, line: 1,
        title: `${app} snippet${used ? ' (still rendered)' : ' (not rendered anywhere)'}`,
        detail: used
          ? `This snippet is still output on the storefront. If ${app} is uninstalled it is dead code (and often loads scripts/CSS on every page).`
          : `Leftover from ${app}. Not used — safe to delete once you confirm the app is gone.`,
        fix: `Check Apps in Shopify admin. If ${app} is uninstalled, remove the render tag(s) and delete ${f.rel}. Newer apps use app embeds (Theme settings → App embeds) instead.` });
    } else if (!used) {
      add({ id: 'unused-snippet', category: 'liquid', severity: 'info', file: f.rel, line: 1,
        title: `Snippet '${name}' is never rendered`, detail: 'Dead code (may be used dynamically — check before deleting).',
        fix: 'Delete it if nothing renders it.' });
    }
  }
  for (const f of files.filter((x) => /^assets\//.test(x.rel))) {
    const app = appFor(path.basename(f.rel));
    if (app) add({ id: 'app-leftover-asset', category: 'apps', severity: 'low', file: f.rel, line: 1,
      title: `${app} asset file`, detail: `Asset added by ${app}. If the app is gone, this is dead weight.`, fix: `Delete it once ${app} is uninstalled and nothing references it.` });
  }

  // --- JS assets: debug leftovers & size ---------------------------------------------------------
  for (const f of files.filter((x) => /^assets\/.+\.js$/.test(x.rel))) {
    const size = fs.statSync(f.full).size;
    const text = contents.get(f.rel) || '';
    if (size > 150_000 && !/\.min\.js$/.test(f.rel)) {
      add({ id: 'large-unminified-js', category: 'performance', severity: 'medium', file: f.rel, line: 1,
        title: `Large unminified JS (${Math.round(size / 1024)} KB)`, detail: 'Shopify doesn\'t minify theme JS for you.', fix: 'Minify it, split it, or load it only on pages that need it.' });
    }
    const dbg = /\bdebugger\s*;/.exec(text);
    if (dbg) add({ id: 'debugger-statement', category: 'liquid', severity: 'medium', file: f.rel, line: lineOf(text, dbg.index),
      title: 'debugger statement left in JS', detail: 'Pauses the page when DevTools is open.', fix: 'Remove it.' });
    const logs = (text.match(/console\.log\(/g) || []).length;
    if (logs > 3) add({ id: 'console-logs', category: 'liquid', severity: 'info', file: f.rel, line: 1,
      title: `${logs} console.log calls`, detail: 'Noise in the console; can leak data.', fix: 'Remove debugging logs.' });
  }

  // de-duplicate (same id+file+line)
  const seen = new Set();
  const unique = findings.filter((x) => { const k = `${x.id}|${x.file}|${x.line}`; if (seen.has(k)) return false; seen.add(k); return true; });
  unique.sort((a, b) => SEV_ORDER.indexOf(a.severity) - SEV_ORDER.indexOf(b.severity) || a.file.localeCompare(b.file) || a.line - b.line);

  return { root, files: files.length, findings: unique, score: score(unique), summary: summarize(unique) };
}

// Yield [tagText] with .index for each <name ...> tag, skipping '>' inside {{ }} / {% %}.
function* htmlTags(text, name) {
  const open = new RegExp(`<${name}\\b`, 'gi');
  let m;
  while ((m = open.exec(text))) {
    let i = m.index + m[0].length, depth = 0;
    for (; i < text.length; i++) {
      const two = text.substr(i, 2);
      if (two === '{{' || two === '{%') { depth++; i++; continue; }
      if (depth && (two === '}}' || two === '%}')) { depth--; i++; continue; }
      if (!depth && text[i] === '>') break;
    }
    const tag = [text.slice(m.index, i + 1)];
    tag.index = m.index;
    yield tag;
    open.lastIndex = i + 1;
  }
}

function appFor(name) {
  const lower = name.toLowerCase();
  for (const [frag, app] of Object.entries(KNOWN_APPS)) if (lower.includes(frag)) return app;
  return null;
}

function score(findings) {
  // Each rule counts at most 3 times so one noisy rule can't zero the score.
  const counts = {};
  let penalty = 0;
  for (const f of findings) {
    counts[f.id] = (counts[f.id] || 0) + 1;
    if (counts[f.id] <= 3) penalty += SEVERITY[f.severity];
  }
  return Math.max(0, 100 - penalty);
}

function summarize(findings) {
  const s = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) s[f.severity]++;
  return s;
}

module.exports = { scanTheme, SEV_ORDER };
