---
name: shopify-bughunt
description: Methodology for auditing a Shopify theme or store for bugs, security problems, slowness, accessibility and SEO issues. Use when the user asks to audit, debug, review, or "find what's wrong with" a Shopify theme or store, or mentions Liquid errors, a slow store, or leftover app code.
---

# Shopify bug hunt — methodology

**Scope:** themes and stores the user owns or is hired to work on. Theme code in the working directory, or a public storefront URL for speed tests. Don't probe admin, checkout or other people's stores.

## The loop

1. **Map** — list `layout/`, `sections/`, `snippets/`, `templates/*.json`, `assets/`, `config/`. Note theme name/version from `config/settings_schema.json` (`theme_info`). Count sections and snippets.
2. **Scan** — run the deterministic scanner: `npx -y github:ambduu/shopify-bughunter scan . --json`. It's fast and repeatable; treat it as leads, not truth.
3. **Verify** — open every critical/high finding. Confirm or reject it with a reason. Common false positives: values already escaped upstream, snippets rendered dynamically via variables, images intentionally full-size (og:image).
4. **Hunt** — go deeper by class with the hunt-* skills:
   - `hunt-theme-security` — leaked tokens, XSS via unescaped output, unsafe JS
   - `hunt-liquid-errors` — missing snippets, schema errors, deprecated tags, logic bugs
   - `hunt-app-leftovers` — code from uninstalled apps
   - `hunt-a11y-seo` — accessibility and SEO basics
   - `hunt-store-speed` — real-world speed via PageSpeed Insights
5. **Rank** — severity × how many pages it affects. Something in `layout/theme.liquid` hits every page.
6. **Report** — for each finding: severity, `file:line`, what's wrong, why it matters to the merchant, exact fix (code). Lead with the top 3 wins.

## Severity guide

| Severity | Examples |
|---|---|
| critical | Admin API token in theme, invalid schema (section unusable), missing `content_for_header` |
| high | XSS from visitor input, Liquid error visible on storefront, render-blocking script in layout, noindex on live pages |
| medium | Full-size images, deprecated `img_url`, missing alt text, clickable divs, external font CSS |
| low | Deprecated `include`, missing width/height, unused app snippets |
| info | Style/cleanup |

## Rules

- Never apply fixes during a hunt; propose them. Use `/shopify-fix` (with the user's OK) to change files.
- If you find a live secret, tell the user immediately and how to rotate it — before anything else.
- Prefer theme-native fixes over adding new apps.
