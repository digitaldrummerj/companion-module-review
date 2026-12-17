---
title: The module depends on @companion-module/base
severity: critical
check: script
from: PKG-DEP
headline: package.json doesn't list @companion-module/base
---
## What goes wrong

The module can't load in Companion.

## Good

`"@companion-module/base": "~2.1.3"` under `dependencies`.

## How to fix

Run `yarn add @companion-module/base` with the version from the template.
