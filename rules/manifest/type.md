---
title: The manifest has the right type
severity: critical
check: script
from: MAN-TYPE
headline: The manifest has the wrong type
---
## What goes wrong

Companion 5 uses `type` to know what kind of module this is, and the module check fails without it.

## Good

`"type": "connection"` for API 2. API 1 modules have no `type`.

## How to fix

Use the template's value.
