---
title: The commit hook matches the template
severity: critical
check: script
from: [{ check: CONFIG-DIFF, files: ".husky/**" }, HUSKY]
headline: The commit hook differs from the template
---
## What goes wrong

The hook formats and checks files before each commit. Without it, unformatted code gets committed.

## Good

`.husky/pre-commit` runs `lint-staged`, exactly as in the TypeScript template.

## How to fix

Copy `.husky/pre-commit` from the template.
