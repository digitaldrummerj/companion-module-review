---
title: The packages install from the lockfile
severity: critical
check: script
from: BUILD-INSTALL
headline: The packages don't install from the lockfile
---
## What goes wrong

The release build can't install the module's packages, so the version can't be published.

## Good

`yarn install --immutable` finishes without changing `yarn.lock`.

## How to fix

Run `yarn install` and commit the changed `yarn.lock`.
