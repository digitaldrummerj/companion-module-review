---
title: The module doesn't use API 2.2 features on an older base
severity: critical
check: script-then-ai
group: api
applies: { api: ">=2.0 <2.2" }
from: LATER-API-2.2
covers: whole-module
---
## What goes wrong

The module doesn't build, or the feature silently does nothing.

## Bad

`storeResult` or `notes` in a preset, colours as text (`'#FF0000'`), `sanitizeVariable`, `Regex.IPV4`, or `family: 'udp6'`, with a base older than 2.2.

## Good

Base `~2.2.x`, which needs Companion 5.1, or a module without these features.

## Not a finding

The module's own function called `sanitizeVariable`.

## How to fix

Update `@companion-module/base` to `~2.2.x`, or remove the feature.
