---
description: Hunt for bugs in a Shopify theme — scanner + manual review across Liquid, security, performance, accessibility, SEO and app leftovers
argument-hint: "[theme folder, default .]"
---

Run a full Shopify bug hunt on the theme at: ${ARGUMENTS:-.}

Use the `shopify-bughunt` skill as the methodology. Steps:

1. Confirm this is a theme the user owns or works on (it's in their working directory — that's enough).
2. Run the deterministic scanner and read its JSON:
   `npx -y github:ambduu/shopify-bughunter scan ${ARGUMENTS:-.} --json`
   (if offline: `node "${CLAUDE_PLUGIN_ROOT}/bin/cli.js" scan ${ARGUMENTS:-.} --json`)
3. Verify every critical/high finding by opening the file — drop false positives and say why.
4. Go beyond the scanner with the hunt-* skills: hunt-theme-security, hunt-liquid-errors, hunt-app-leftovers, hunt-a11y-seo.
5. Report: health score, then findings grouped by severity with `file:line`, why it matters, and the exact fix.
   End with the 3 fixes that give the biggest win. Offer to apply them (`/shopify-fix`).

Do not edit files in this command.
