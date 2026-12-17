---
title: The module uses the template's Yarn version
severity: critical
check: script
from: PKG-YARN
headline: package.json asks for the wrong Yarn version
---
## What goes wrong

The release build uses Yarn 4. Another version can install different packages or fail.

## Good

`"packageManager": "yarn@4.x.x"`

## How to fix

Copy `packageManager` from the template and run `yarn install`.
