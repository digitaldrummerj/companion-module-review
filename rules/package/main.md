---
title: main points at a file that exists
severity: critical
check: script
from: PKG-MAIN
headline: main in package.json points at a file that doesn't exist
---
## What goes wrong

The build can't find the module's code.

## Good

`main` names the built entry file. It may have another name than the template's.

## How to fix

Correct `main` in `package.json`.
