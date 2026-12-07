<div align="center">

# 🦈 shopify-bughunter

**Find what's broken and slow in your Shopify store — and exactly how to fix it.**

A Claude Code plugin + zero-dependency CLI that hunts bugs in Shopify themes and explains *why a store is slow*,
naming the app, pixel or theme file responsible.

[**Questions? Ask in Discussions**](https://github.com/ambduu/shopify-bughunter/discussions)

</div>

---

```text
$ npx github:ambduu/shopify-bughunter speed mystore.com

  Performance 34/100
  LCP 6.1 s   TBT 1.4 s   CLS 0.210   FCP 2.9 s   Server 920 ms

  Why it's slow — biggest problems first

  1. Largest Contentful Paint is 6.1 s — and the LCP image is lazy-loaded
     • LCP element: Hero slideshow image <img … loading="lazy" class="slideshow__image">
     Fix: set loading: 'eager' and fetchpriority: 'high' on the first slide only …

  2. Apps and tracking scripts are using 2.1 s of main-thread time
     • Judge.me reviews [app] — 620 ms CPU, 310 ms blocking, 96 KB
     • Meta (Facebook) Pixel [tracking] — 410 ms CPU, 180 ms blocking
     • PageFly page builder [app] — 360 ms CPU
     Fix: disable unused app embeds, load chat on interaction, move pixels to Customer Events …

  3. Images could be ~2.0 MB smaller
  4. 3 render-blocking files delay first paint by ~1.4 s
  …
```
<sub>Example output from the test fixture (`tests/fixtures/psi-sample.json`), not a real store.</sub>

```text
$ npx github:ambduu/shopify-bughunter scan ./my-theme

  Health score 0/100   2 critical · 6 high · 10 medium · 5 low · 2 info

  SECURITY
  🟥 critical Shopify Admin API access token (shpat_) committed in theme code
     assets/custom.js:1
     → Revoke/rotate the credential now in Shopify admin, then remove it from the theme …
  🟧 high     Visitor-controlled value printed without escaping: search.terms
     sections/search-results.liquid:1
     → Add the escape filter: {{ search.terms | escape }}

  LIQUID
  🟧 high     Renders missing snippet 'judgeme_widgets' (looks like Judge.me)
     layout/theme.liquid:9
     → Remove the {% render 'judgeme_widgets' %} tag, or reinstall Judge.me …
```

## What it finds

| Hunt | Examples |
|---|---|
| ⚡ **Store speed** | Lazy-loaded hero (slow LCP), app & pixel JavaScript cost **per app**, render-blocking jQuery/fonts, oversized images, unused JS, layout shifts from review stars / BNPL widgets, slow Liquid (TTFB), huge DOM |
| 🔐 **Security** | Admin API tokens & secrets in theme files, XSS from unescaped `search.terms` / customer / line-item input, unsafe `innerHTML`, tab-nabbing |
| 💧 **Liquid** | Missing snippets ("Could not find asset"), invalid `{% schema %}` JSON, range defaults that block saving, duplicate setting ids, deprecated `include` / `img_url`, missing `block.shopify_attributes` |
| 🧟 **App leftovers** | Snippets, assets and render tags from uninstalled apps (Judge.me, PageFly, GemPages, Vitals, Bold, Loox, Klaviyo, Privy …) |
| ♿ **Accessibility** | Missing alt text, removed focus outlines, clickable divs, missing `lang` |
| 🔎 **SEO** | Missing title / meta description / canonical / viewport, hardcoded `noindex` |

Speed analysis maps every script to its owner: **app**, **tracking pixel**, **theme asset**, **embed** or
**Shopify platform** (Shop Pay etc. — which merchants can't change, so it doesn't blame them).

## Use it in Claude Code (recommended)

```text
/plugin marketplace add ambduu/shopify-bughunter
/plugin install shopify-bughunter@shopify-bughunter
```

Then, inside your theme folder:

| Command | What it does |
|---|---|
| `/shopify-hunt` | Full bug hunt — scanner + Claude verifies each finding and digs deeper |
| `/shopify-speed mystore.com` | Why is the store slow? Ranked causes with the app/file responsible |
| `/shopify-fix top 3` | Applies fixes safely, one change at a time, then re-scans |
| `/shopify-report . mystore.com` | Client-ready audit report in Markdown |

Skills included: `shopify-bughunt` (methodology), `hunt-store-speed`, `hunt-theme-security`,
`hunt-liquid-errors`, `hunt-app-leftovers`, `hunt-a11y-seo`. Claude picks them up automatically when you ask
things like *"why is my store slow?"* or *"is my theme secure?"*.

## Use the CLI

Needs Node 18+. No install, no dependencies.

```bash
npx github:ambduu/shopify-bughunter scan <theme-folder> [--json] [--md report.md] [--min high]
npx github:ambduu/shopify-bughunter speed <store-url>   [--desktop] [--key API_KEY] [--json] [--md report.md]
npx github:ambduu/shopify-bughunter speed --from pagespeed.json     # analyze a saved PSI or Lighthouse report
```

Get the theme code with `shopify theme pull`.

**PageSpeed quota:** the free shared PageSpeed Insights quota runs out quickly. Get a free API key at
[developers.google.com/speed/docs/insights/v5/get-started](https://developers.google.com/speed/docs/insights/v5/get-started)
and pass `--key` or set `PSI_API_KEY`. Or run `npx lighthouse <url> --output=json --output-path=lh.json`
and use `--from lh.json`.

## Scope & responsible use

- **In scope:** themes you own or are hired to work on, and public storefront pages for speed tests.
- **Out of scope:** probing Shopify admin, checkout, APIs, or other people's stores for vulnerabilities.
  Found a bug in Shopify itself? Report it through [Shopify's bug bounty](https://hackerone.com/shopify).
- The scanner is static analysis. Treat findings as leads — Claude verifies them in `/shopify-hunt`.

## Accuracy

Tested against Shopify's own Dawn theme to keep false positives low (Dawn scores 82/100 — mostly
defence-in-depth escaping and full-size icon images). Run the tests with `npm test`.

## Questions & help

Not sure what a finding means, or think it's a false positive? [Ask in Discussions](https://github.com/ambduu/shopify-bughunter/discussions/categories/q-a). Paste the finding (or the `speed` output) and your theme name.

## Contributing

Ideas for new hunts are very welcome — open an issue or PR:

- [ ] More app fingerprints (send me the snippet names your uninstalled apps left behind!)
- [ ] `templates/*.json` checks for removed app blocks
- [ ] Theme Inspector (Liquid profiling) import
- [ ] GitHub Action that comments the health score on pull requests

If this saved you a debugging session, a ⭐ helps other Shopify devs find it.

## Related

- [shopify-blocks](https://github.com/ambduu/shopify-blocks) — copy-paste sections for Shopify themes
- [Shopify Theme Check](https://github.com/Shopify/theme-tools) — Shopify's official linter (use both!)

## Need custom Shopify work?

This project comes from the brewhouse at **[codebrew](https://codebrew.pt)**: Shopify & Shopify Plus development from Portugal: custom themes, Checkout UI extensions, Shopify Functions, speed and CRO.
[Hire a Shopify developer →](https://codebrew.pt/hire-shopify-developer.html)

## License

[MIT](LICENSE) © Amrit (ambduu)
