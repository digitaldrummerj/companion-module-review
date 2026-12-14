---
title: package.json has the template's lint-staged section
severity: critical
check: script
from: PKG-LINTSTAGED
headline: package.json has no lint-staged section
---
## What goes wrong

The commit hook has nothing to run, so unformatted code gets committed.

## Good

The same `lint-staged` section as the template.

## How to fix

Copy the `lint-staged` section from the template.
