---
description: Fix bugs found by /shopify-hunt or /shopify-speed — safely, one change at a time
argument-hint: "[finding id, file, or 'top 3']"
---

Fix these Shopify theme issues: ${ARGUMENTS:-the top 3 findings from the last hunt}

Rules:
- If there's no recent hunt in this conversation, run `npx -y github:ambduu/shopify-bughunter scan . --json` first.
- Show a short plan and wait for the user's OK before editing more than 3 files.
- Make minimal, targeted edits. Keep the theme's code style. Never delete snippets/app code without confirming the app is uninstalled.
- Never touch secrets yourself beyond removing them from the theme — tell the user to rotate them in Shopify admin.
- After editing, rerun the scanner and show the before/after health score.
- Remind the user to preview with `shopify theme dev` or on an unpublished theme before publishing.
