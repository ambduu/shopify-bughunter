---
name: hunt-liquid-errors
description: Find Liquid bugs in a Shopify theme — "Liquid error" messages on the storefront, missing snippets, invalid section schema, range/step errors, deprecated tags and filters, nil errors and logic bugs. Use when the user sees Liquid errors, the theme editor refuses to save, or during a Shopify theme audit.
---

# Hunt: Liquid errors

## Storefront "Liquid error" messages
- `Could not find asset snippets/x.liquid` → a `{% render 'x' %}` points to a deleted snippet — usually an uninstalled app. Remove the tag.
- `Liquid error: comparison of String with Integer` → comparing a setting string to a number; use `| plus: 0` to cast.
- `Liquid error: undefined method` / nil → guard with `{% if object != blank %}`.
- `Liquid syntax error` → unclosed `{% if %}`/`{% for %}`/`{% comment %}` or a `{{` inside a `{% %}` tag.

## Section/block schema (theme editor won't save)
- JSON must parse (trailing commas!).
- Unique `id`s per settings list; block `type`s unique per section.
- `range`: default must be a step between min and max; at most 101 steps.
- `select`/`radio`: default must be one of the option values.
- `presets` needed to appear in *Add section*; `enabled_on`/`disabled_on` for app-only templates.
- `"limit"`, `"max_blocks"` (≤ 50) respected.
- `{{ block.shopify_attributes }}` on each block root (editor selection).

## Deprecated / slow patterns
- `{% include %}` → `{% render %}` (pass variables explicitly)
- `img_url` → `image_url` + `image_tag`
- `| json` of entire products in loops → output only needed fields
- `all_products['handle']` in loops (max 20 lookups/page) → use a collection or metafield
- Nested `for` loops over `collections` / `linklists` — quadratic render time
- `{% paginate %}` missing on large loops (collections > 50 products silently truncate)

## JSON templates
- `templates/*.json` reference section types that must exist in `sections/`.
- `order` lists only keys that exist in `sections`.

Run `shopify theme check` (Shopify CLI) when available — it catches many of these. Report with file:line and the corrected code.
