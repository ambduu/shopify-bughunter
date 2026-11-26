---
name: hunt-app-leftovers
description: Find code left behind by uninstalled Shopify apps — snippets, assets, render tags, script tags and settings that slow the store or cause Liquid errors. Use when the user has removed apps, sees "Could not find asset" errors, or wants to clean up and speed up a theme.
---

# Hunt: app leftovers

Uninstalling a Shopify app does **not** remove the code it injected into older themes. Leftovers cause Liquid errors and load dead scripts on every page.

## Find candidates
1. `snippets/` and `assets/` files named after apps: judgeme, loox, yotpo, stamped, okendo, pagefly, gempages, shogun, zipify, vitals, bold, globo, booster, privy, klaviyo, omnisend, smile, swym, recharge, hextom, tidio, gorgias, instafeed, ali-reviews, rivyo…
2. In `layout/theme.liquid`: `{% render %}` / `{% include %}` of those, `<script src>` to app domains, and inline `<script>` blocks with app names.
3. `templates/*.json` with app blocks of type `shopify://apps/...` for apps that are gone (theme editor shows "App block not found").
4. `config/settings_data.json` blocks for disabled app embeds.
5. Page-builder templates (`templates/page.pf-*.liquid`, `page.gem-*`, `page.shogun-*`) still assigned to pages.

## Verify before deleting
Ask the user for their **installed apps list** (Shopify admin → Apps). Only flag code as dead when the app is not in the list. Something can look unused but be rendered dynamically.

## Clean-up plan (propose, don't execute without OK)
- Duplicate the theme first (Online Store → Themes → … → Duplicate).
- Remove render tags/script tags → delete snippets/assets → re-check the storefront for Liquid errors.
- Modern apps use **app embeds** — toggle those in Theme settings → App embeds instead of editing code.
