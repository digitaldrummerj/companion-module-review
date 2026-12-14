---
title: The template's scripts are there
severity: critical
check: script
from: PKG-SCRIPT
combine: true
headline: package.json is missing scripts from the template
---
## What goes wrong

The release build and the GitHub checks run these scripts by name and fail when one is missing.

## Good

Every script in the template's `package.json` is there. Extra scripts are fine.

## How to fix

Copy the missing scripts from the template.
