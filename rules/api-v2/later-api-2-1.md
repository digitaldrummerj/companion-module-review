---
title: An API 2.0 module doesn't use API 2.1 features
severity: critical
check: script-then-ai
group: api
applies: { api: "2.0" }
from: LATER-API-2.1
covers: whole-module
---
## What goes wrong

The module doesn't build, or Companion ignores the feature, so a preset or action doesn't work.

## Bad

`hasResult`, `context.signal`, `layered` or `alternatives` presets, `internal:…` actions in presets, feedback variables in presets, `affectedProperties`, or `node26`, with base 2.0.

## Good

Base `~2.1.x`, which needs Companion 5.0, or a module without these features.

## How to fix

Update `@companion-module/base` to `~2.1.x`, or remove the feature.
