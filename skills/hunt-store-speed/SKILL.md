---
name: hunt-store-speed
description: Explain why a Shopify store is slow using Google PageSpeed Insights / Lighthouse, mapping each problem to the app, pixel or theme file responsible, with Shopify-specific fixes. Use when the user asks why their store is slow, about PageSpeed/Lighthouse/Core Web Vitals scores, LCP, CLS, INP or TBT.
---

# Hunt: why is the store slow?

## Get the data

```bash
npx -y github:ambduu/shopify-bughunter speed <store-url> --json            # mobile (what Google ranks on)
npx -y github:ambduu/shopify-bughunter speed <store-url> --desktop --json
```

- 429 / quota error → the shared PageSpeed quota is used up. Ask for a free API key and pass `--key KEY` (or `PSI_API_KEY`).
  Alternative: user runs the test at https://pagespeed.web.dev, or `npx lighthouse <url> --output=json --output-path=lh.json`, then `--from lh.json`.
- Password-protected stores can't be tested — ask the user to remove the password temporarily or test a preview URL that is public.
- Test the **homepage, a collection page and a product page** — they're slow for different reasons.
- Scores vary ±10 between runs. Run 2–3 times before concluding.

## Read it like a Shopify expert

| Symptom | Usual Shopify cause | Fix |
|---|---|---|
| High TBT / INP | App scripts: reviews, chat, popups, upsells, page builders; GTM with many tags | Remove unused apps, disable unused app embeds, load chat on interaction, move pixels to Customer Events |
| Slow LCP | Hero image lazy-loaded, JS slideshow, 3000 px upload, page-builder hero | First image `loading: 'eager'`, `fetchpriority: 'high'`, sized `image_url` + `widths`; static first slide |
| Render-blocking | jQuery / theme JS without `defer` in theme.liquid, Google Fonts `<link>` | `defer`, Shopify font_picker fonts, critical CSS |
| High CLS | Review stars, BNPL messaging, announcement bars injected late; images without dimensions | Reserve space (`min-height`), image_tag dimensions |
| Slow server response (TTFB) | Heavy Liquid: nested loops over collections, huge mega menus, 50+ products per page | Theme Inspector for Chrome, paginate, simplify menus |
| Huge page weight | GIFs, autoplay hero video, unsized product images | MP4/poster image, `image_url: width:` |

**Things the merchant can't fix:** `shopifycloud` scripts (Shop Pay, analytics) and checkout. Say so instead of blaming them.

## Report

1. Score + Core Web Vitals. If real-visitor (CrUX) data exists, lead with that — it's what Google uses.
2. Ranked reasons. For each: the named culprit (app, pixel or file), its cost in ms/KB, and the fix.
3. If theme code is available, open the responsible files (hero section, `layout/theme.liquid`, app snippets) and show the exact change.
4. A to-do list: **Quick wins** (app embeds off, defer scripts, eager hero) → **Theme work** → **App decisions** for the merchant.
