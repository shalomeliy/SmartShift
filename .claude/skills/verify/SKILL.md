---
name: verify
description: "Check a SmartShift change end to end by running it and trying to break it. Use before shipping any behavior change; not for docs-only changes."
---

# Verify

1. `npm run verify` (lint, tests, build).
2. `npm run e2e` (Playwright on the fake Drive, port 5181).
3. Open the changed screen in the running app and try to break it: empty and very long input, double click, back button mid-action, phone width, slow network (`node scripts/slow-network.cjs <base-url>`), feature turned off, regular manager vs admin, another team.
4. Never use the real Anthropic key (CLAUDE.md "Never spend the API key locally").

Report to the owner in Hebrew: what you ran, what it showed, and what was not checked. If something did not build or start, quote the error. Never weaken a check to make it pass. After a UI change, say how he can check it himself.

For a speed or size request, agree on a number first (for example "screen opens in under 500 ms"), measure before, change, measure again, and repeat until the number is met or you can say why it cannot be.
