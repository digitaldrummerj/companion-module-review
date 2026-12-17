---
title: The API version is explicit
severity: medium
check: script
from: API-AMBIGUOUS
headline: The module's API version isn't fixed
---
## What goes wrong

`package.json` allows several versions of `@companion-module/base`, and no lockfile says which one is used. A later install can pick a newer API that needs a newer Companion than users have.

## Bad

`"@companion-module/base": "^2.0.0"` without a `yarn.lock`.

## Good

`"@companion-module/base": "~2.1.3"`, or a committed `yarn.lock`.

## How to fix

Use a `~2.N.x` range, or commit the lockfile.
