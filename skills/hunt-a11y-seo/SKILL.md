---
name: hunt-a11y-seo
description: Audit a Shopify theme for accessibility and on-page SEO problems — alt text, keyboard focus, buttons, headings, colour contrast, title/meta/canonical, structured data, noindex and hreflang. Use during a Shopify theme audit or when the user asks about accessibility, ADA/WCAG or SEO of their store.
---

# Hunt: accessibility & SEO

## Accessibility (WCAG 2.2 AA basics)
- Images: `alt="{{ image.alt | escape }}"`; decorative images `alt=""`. Product images with empty alt text in admin → tell the merchant to fill them in (Products → media → alt text).
- Interactive elements are `<button>`/`<a href>`, not `<div onclick>`. Icon-only buttons need `aria-label` (cart, search, close, menu).
- Focus is visible: no `outline: none` without a `:focus-visible` replacement.
- Drawers/modals: focus moves in, `Esc` closes, focus returns, background `inert`.
- Forms: every input has a `<label>`; errors announced (`role="alert"` / `aria-live`).
- Colour contrast ≥ 4.5:1 for text — check theme colour settings (sale badges and placeholder text often fail).
- `<html lang="{{ request.locale.iso_code }}">`; one `<h1>` per page; sliders pause and have controls; `prefers-reduced-motion` respected.

## SEO
- `layout/theme.liquid`: `<title>`, `meta description` from `page_description`, `<link rel="canonical" href="{{ canonical_url }}">`, viewport meta.
- No hardcoded `noindex`. Robots changes belong in `robots.txt.liquid`.
- One `<h1>` per template: product title on product pages, collection title on collections — not the logo.
- Structured data: Product JSON-LD with `offers`, `price`, `availability`, `aggregateRating` only if real reviews are shown; Organization and BreadcrumbList; FAQPage only for visible FAQs.
- Multi-language/market stores: `hreflang` alternates (Shopify adds them via `content_for_header` — don't duplicate).
- Collection filter/sort URLs shouldn't be linked in a way that creates crawl traps.

Report with file:line and corrected code.
