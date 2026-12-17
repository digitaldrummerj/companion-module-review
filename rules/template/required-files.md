---
title: Every file the template has is there
severity: critical
check: script
from: FILE-MISSING
combine: true
headline: Required template files are missing
---
## What goes wrong

People who build, test or maintain the module rely on these files being there. Without them the module behaves differently from every other Companion module, and problems are harder to trace.

## Bad

The module has no `.yarnrc.yml` or no `companion/HELP.md`.

## Good

Every file the module's own template tracks exists in the module. The module's `src/`, `README.md` and `yarn.lock` contents are its own.

## How to fix

Copy the missing files from the template for this API version, without changing them.
