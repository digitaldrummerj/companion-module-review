---
title: Build output and installed packages aren't committed
severity: critical
check: script
from: GITIGNORED-COMMITTED
combine: true
headline: Files that should be ignored are committed
---
## What goes wrong

Committed build output goes stale: people can end up reading or running old code that doesn't match the source.

## Bad

`dist/`, `pkg/`, `node_modules/` or a `.tgz` file is in the repository.

## Good

Nothing that the template's `.gitignore` excludes is in the repository.

## How to fix

Remove the files from git and keep them on disk:

```bash
git rm -r --cached dist
```
