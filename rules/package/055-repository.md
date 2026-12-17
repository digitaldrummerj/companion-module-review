---
title: repository.url points at the Bitfocus repository
severity: critical
check: script
from: PKG-REPO
headline: repository.url doesn't point at the Bitfocus repository
---
## What goes wrong

Links to the module's code and issues lead to the wrong place.

## Bad

`git+https://github.com/someone/companion-module-x.git`

## Good

`git+https://github.com/bitfocus/companion-module-x.git`

## How to fix

Use the Bitfocus repository address.
