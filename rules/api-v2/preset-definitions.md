---
title: Presets are passed with their structure
severity: critical
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: V1-PRESETS-SINGLE-ARG
covers: whole-module
---
## What goes wrong

No presets show up in Companion.

## Bad

```ts
this.setPresetDefinitions(presets)
```

## Good

```ts
this.setPresetDefinitions(structure, presets)
```

## How to fix

Pass the list of sections first and the presets second.
