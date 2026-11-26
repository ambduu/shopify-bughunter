#!/usr/bin/env node
// shopify-bughunter CLI
//   npx github:ambduu/shopify-bughunter scan ./my-theme
//   npx github:ambduu/shopify-bughunter speed mystore.com
'use strict';

const fs = require('fs');
const { scanTheme, SEV_ORDER } = require('../engine/scan');
const { analyzePSI, runPSI, ms } = require('../engine/speed');

const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const c = { bold: paint(1), dim: paint(2), red: paint(31), green: paint(32), yellow: paint(33), blue: paint(34), mag: paint(35), cyan: paint(36), orange: paint('38;5;209') };
const SEV_COLOR = { critical: c.red, high: c.orange, medium: c.yellow, low: c.blue, info: c.dim };
const SEV_ICON = { critical: '🟥', high: '🟧', medium: '🟨', low: '🟦', info: '⬜' };
const LOGO = `${c.orange('🦈 shopify-bughunter')}`;

function help() {
  console.log(`
${LOGO} — find what's broken and slow in your Shopify theme

${c.bold('Commands')}
  scan <theme-folder>     Scan theme code for bugs (Liquid, security, performance, a11y, SEO, app leftovers)
  speed <store-url>       Explain why a store is slow, using Google PageSpeed Insights

${c.bold('Options')}
  --json                  Print JSON instead of a report
  --md <file>             Also write a Markdown report
  --min <severity>        scan: hide findings below critical|high|medium|low|info (default: low)
  --desktop               speed: test desktop instead of mobile
  --key <api-key>         speed: PageSpeed Insights API key (or env PSI_API_KEY)
  --from <psi.json>       speed: analyze a saved PageSpeed JSON response instead of fetching

${c.bold('Examples')}
  npx github:ambduu/shopify-bughunter scan .
  npx github:ambduu/shopify-bughunter speed mystore.com --md speed-report.md

Only scan themes and stores you own or have permission to work on.
`);
}

function parse(argv) {
  const o = { _: [], json: false, md: null, min: 'low', desktop: false, key: undefined, from: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--md') o.md = argv[++i];
    else if (a === '--min') o.min = argv[++i];
    else if (a === '--desktop') o.desktop = true;
    else if (a === '--key') o.key = argv[++i];
    else if (a === '--from') o.from = argv[++i];
    else if (a === '-h' || a === '--help') o.help = true;
    else o._.push(a);
  }
  return o;
}

// ---------------------------------------------------------------- scan
function scanCmd(opts) {
  const dir = opts._[0] || '.';
  const result = scanTheme(dir);
  const minIdx = SEV_ORDER.indexOf(opts.min);
  const shown = result.findings.filter((f) => SEV_ORDER.indexOf(f.severity) <= (minIdx < 0 ? 3 : minIdx));

  if (opts.json) { console.log(JSON.stringify({ ...result, findings: shown }, null, 2)); return result; }

  const s = result.summary;
  const grade = result.score >= 90 ? c.green : result.score >= 70 ? c.yellow : c.red;
  console.log(`\n${LOGO}  ${c.dim(result.root)}  ${c.dim(`(${result.files} files)`)}\n`);
  console.log(`  Health score ${grade(c.bold(`${result.score}/100`))}   ` +
    SEV_ORDER.map((k) => `${SEV_COLOR[k](s[k])} ${k}`).join(c.dim(' · ')) + '\n');

  const byCat = {};
  for (const f of shown) (byCat[f.category] = byCat[f.category] || []).push(f);
  for (const [cat, list] of Object.entries(byCat)) {
    console.log(c.bold(`  ${cat.toUpperCase()}  ${c.dim(`(${list.length})`)}`));
    for (const f of list) {
      console.log(`  ${SEV_ICON[f.severity]} ${SEV_COLOR[f.severity](f.severity.padEnd(8))} ${f.title}`);
      console.log(`     ${c.cyan(`${f.file}:${f.line}`)}`);
      console.log(`     ${c.dim('→ ' + f.fix)}`);
    }
    console.log('');
  }
  if (!shown.length) console.log(c.green('  No issues found at this level. Nice theme! 🎉\n'));
  const hidden = result.findings.length - shown.length;
  if (hidden) console.log(c.dim(`  ${hidden} lower-severity finding(s) hidden — use --min info to see all.\n`));
  if (opts.md) { fs.writeFileSync(opts.md, scanMarkdown(result)); console.log(`  Report written to ${opts.md}\n`); }
  return result;
}

function scanMarkdown(r) {
  const lines = [
    `# Shopify theme bug report`,
    ``,
    `**Health score: ${r.score}/100** · ${SEV_ORDER.map((k) => `${r.summary[k]} ${k}`).join(' · ')}`,
    ``,
    `Scanned \`${r.root}\` (${r.files} files) with [shopify-bughunter](https://github.com/ambduu/shopify-bughunter).`,
    ``,
    `| | Severity | Issue | File | Fix |`,
    `|---|---|---|---|---|`,
  ];
  for (const f of r.findings) {
    lines.push(`| ${SEV_ICON[f.severity]} | ${f.severity} | ${f.title.replace(/\|/g, '\\|')} | \`${f.file}:${f.line}\` | ${f.fix.replace(/\|/g, '\\|')} |`);
  }
  return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------- speed
async function speedCmd(opts) {
  const target = opts._[0];
  if (!target && !opts.from) { console.error(c.red('Give me a store URL, e.g.  speed mystore.com')); process.exit(1); }
  let json;
  if (opts.from) json = JSON.parse(fs.readFileSync(opts.from, 'utf8'));
  else {
    if (!opts.json) process.stdout.write(`\n${LOGO}  Running PageSpeed Insights (${opts.desktop ? 'desktop' : 'mobile'}) for ${target} … this takes ~20–40 s\n`);
    json = await runPSI(target, { strategy: opts.desktop ? 'desktop' : 'mobile', key: opts.key });
  }
  const r = analyzePSI(json);
  if (opts.json) { console.log(JSON.stringify(r, null, 2)); return r; }

  const m = r.metrics;
  const col = (v, good, ok) => (v == null ? c.dim('n/a') : v <= good ? c.green : v <= ok ? c.yellow : c.red);
  const scoreCol = m.score >= 90 ? c.green : m.score >= 50 ? c.yellow : c.red;
  console.log(`\n${LOGO}  ${c.bold(r.url)}  ${c.dim(`${r.strategy} · Lighthouse ${r.lighthouseVersion}`)}\n`);
  console.log(`  Performance ${scoreCol(c.bold(`${m.score}/100`))}`);
  console.log(`  LCP ${col(m.lcp, 2500, 4000)(ms(m.lcp))}   TBT ${col(m.tbt, 200, 600)(ms(m.tbt))}   CLS ${col(m.cls, 0.1, 0.25)(m.cls != null ? m.cls.toFixed(3) : 'n/a')}   FCP ${col(m.fcp, 1800, 3000)(ms(m.fcp))}   Server ${col(m.ttfb, 600, 1800)(m.ttfb != null ? ms(m.ttfb) : 'n/a')}`);
  if (r.field.overall) {
    const f = r.field;
    console.log(c.dim(`  Real visitors (Chrome UX Report, p75): LCP ${f.lcp ? ms(f.lcp.p75) : 'n/a'} · INP ${f.inp ? ms(f.inp.p75) : 'n/a'} · CLS ${f.cls ? (f.cls.p75 / 100).toFixed(2) : 'n/a'} — ${f.overall}`));
  }
  console.log('');
  if (!r.reasons.length) console.log(c.green('  No major slowdowns found. 🚀\n'));
  console.log(c.bold('  Why it\'s slow — biggest problems first\n'));
  r.reasons.forEach((x, i) => {
    console.log(`  ${c.orange(c.bold(`${i + 1}.`))} ${c.bold(x.title)}`);
    for (const e of x.evidence) console.log(`     ${c.dim('•')} ${e}`);
    console.log(`     ${c.green('Fix:')}`);
    for (const f of x.fix) console.log(`       ${c.dim('-')} ${f}`);
    console.log('');
  });
  if (opts.md) { fs.writeFileSync(opts.md, speedMarkdown(r)); console.log(`  Report written to ${opts.md}\n`); }
  return r;
}

function speedMarkdown(r) {
  const m = r.metrics;
  const out = [
    `# Why is ${r.url} slow?`,
    ``,
    `PageSpeed Insights (${r.strategy}), analyzed by [shopify-bughunter](https://github.com/ambduu/shopify-bughunter).`,
    ``,
    `| Performance | LCP | TBT | CLS | FCP | Server response |`,
    `|---|---|---|---|---|---|`,
    `| **${m.score}/100** | ${ms(m.lcp)} | ${ms(m.tbt)} | ${m.cls != null ? m.cls.toFixed(3) : 'n/a'} | ${ms(m.fcp)} | ${m.ttfb != null ? ms(m.ttfb) : 'n/a'} |`,
    ``,
  ];
  r.reasons.forEach((x, i) => {
    out.push(`## ${i + 1}. ${x.title}`, '');
    for (const e of x.evidence) out.push(`- ${e}`);
    if (x.evidence.length) out.push('');
    out.push('**Fix**', '');
    for (const f of x.fix) out.push(`- ${f}`);
    out.push('');
  });
  return out.join('\n');
}

// ---------------------------------------------------------------- main
(async () => {
  const [cmd, ...rest] = process.argv.slice(2);
  const opts = parse(rest);
  try {
    if (cmd === 'scan') scanCmd(opts);
    else if (cmd === 'speed') await speedCmd(opts);
    else help();
  } catch (err) {
    console.error(c.red(`\n  ${err.message}\n`));
    process.exit(1);
  }
})();
