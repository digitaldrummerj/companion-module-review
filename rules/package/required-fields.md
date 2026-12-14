---
title: package.json has every field the template has
severity: critical
check: script
from: [PKG-FIELD, PKG-PARSE]
combine: true
headline: package.json is missing fields from the template
---
## What goes wrong

The build and the shared checks read these fields and can fail or pick the wrong tools without them.

## Good

Every top-level field in the template's `package.json` is there.

## How to fix

Copy the missing fields from the template and fill in the module's own values.
