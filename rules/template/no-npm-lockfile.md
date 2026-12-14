---
title: The module uses Yarn, not npm
severity: critical
check: script
from: NPM-LOCK
headline: package-lock.json is committed
---
## What goes wrong

Companion modules are built with Yarn. With two lockfiles, the maintainer and the release build can get different package versions.

## Good

Only `yarn.lock` is committed.

## How to fix

Delete `package-lock.json` and run `yarn install`.
