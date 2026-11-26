---
description: Write a client-ready Shopify audit report (bugs + speed) as Markdown
argument-hint: "[theme folder] [store URL]"
---

Create a client-ready audit report for: $ARGUMENTS

1. Run `npx -y github:ambduu/shopify-bughunter scan <folder> --md theme-report.md` and, if a URL was given, `npx -y github:ambduu/shopify-bughunter speed <url> --md speed-report.md`.
2. Combine them into `shopify-audit.md` written for a store owner (not a developer):
   - Summary: health score, speed score, the 3 biggest problems in one sentence each
   - Business impact of each (conversion, SEO, trust)
   - Recommended fixes with effort estimate (quick win / half day / needs app decision)
   - Appendix: full technical findings with file:line
3. Keep the tone factual and positive. No fear-mongering.
