---
title: The manifest and package.json start the same file
severity: critical
check: script
from: ENTRY-MISMATCH
headline: The manifest and package.json name different start files
---
## What goes wrong

The file that gets tested isn't the one Companion runs.

## Good

`"main": "dist/main.js"` and `"entrypoint": "../dist/main.js"`.

## How to fix

Make `runtime.entrypoint` in the manifest and `main` in `package.json` point at the same file.
