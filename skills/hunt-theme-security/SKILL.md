---
name: hunt-theme-security
description: Find security bugs in a Shopify theme the user owns — leaked API tokens/secrets in theme files, XSS from unescaped visitor input in Liquid, unsafe JavaScript (innerHTML with URL params, eval), and risky third-party scripts. Use during a Shopify audit or when the user asks if their theme is secure.
---

# Hunt: theme security

Theme files are **public**: `assets/` are downloadable from the CDN and all Liquid output reaches the browser. Anything secret in a theme is leaked.

## 1. Secrets (critical)
Search all files for: `shpat_`, `shpca_`, `shppa_`, `shpss_` (Shopify Admin tokens/secrets), `X-Shopify-Access-Token`, `sk_live_`, `AKIA`, `PRIVATE KEY`, `xox[bp]-`, webhook URLs with tokens, `password`, `api_key`, `secret` in `config/settings_data.json` too.
- Storefront API tokens and public Google Maps keys are designed to be public — note them, but check the Maps key is HTTP-referrer restricted.
- If found: tell the user **first**: rotate in Shopify admin → Settings → Apps → Develop apps (or the provider), then remove from the theme. Admin API calls belong in an app backend or app proxy.

## 2. XSS from Liquid output (high)
Shopify Liquid does **not** auto-escape. Visitor-controlled values must be escaped:
- `search.terms` → `{{ search.terms | escape }}`
- `customer.first_name`, `customer.note` (customers type these themselves)
- `line_item.properties` / `property.last` (buyer-entered engraving text etc.)
- `cart.attributes[...]`, `cart.note`
- URL parameters read in Liquid via `request` or in JS via `location.search`
Inside `<script>` use `| json`, never quotes around raw output: `var q = {{ search.terms | json }};`

## 3. Unsafe JavaScript (high/medium)
In `assets/*.js` and inline scripts look for:
- `innerHTML`, `insertAdjacentHTML`, `document.write`, jQuery `.html()` fed from `location`, `URLSearchParams`, `document.referrer`, `postMessage` data, or cart/customer JSON
- `eval`, `new Function`, `setTimeout("string")`
- `postMessage` listeners that don't check `event.origin`
Fix with `textContent`, DOM building, or an escaping helper.

## 4. Third-party scripts (medium)
List every external `<script src>` domain. Unknown or abandoned domains are a supply-chain risk — and often a dead app. Prefer app embeds and Shopify Customer Events.

Report each finding with `file:line`, an exploit sketch in one sentence (no weaponised payloads), and the fix.
