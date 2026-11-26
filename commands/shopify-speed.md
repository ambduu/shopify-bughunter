---
description: Explain why a Shopify store is slow (PageSpeed Insights + Shopify-specific causes and fixes)
argument-hint: "<store URL> [--desktop]"
---

Find out why this Shopify store is slow: $ARGUMENTS

Use the `hunt-store-speed` skill. Steps:

1. Run: `npx -y github:ambduu/shopify-bughunter speed $ARGUMENTS --json`
   - If PageSpeed returns 429 (quota), ask the user for a free API key (https://developers.google.com/speed/docs/insights/v5/get-started) and rerun with `--key`, or have them save the JSON from pagespeed.web.dev and run with `--from file.json`.
2. Explain the result in plain language: score, Core Web Vitals (lab and real-visitor data if present), then the ranked reasons.
3. For each reason name the **specific app, pixel or theme file** responsible and the concrete fix.
4. If the theme code is in the working directory, find the exact files to change (hero section, theme.liquid script tags, app snippets) and quote the lines.
5. Finish with a prioritised to-do list: quick wins (minutes), theme fixes (hours), app decisions (talk to the merchant).
