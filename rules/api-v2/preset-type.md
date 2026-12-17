---
title: Presets use the API 2 types
severity: critical
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: V1-PRESET-BUTTON-CATEGORY
covers: whole-module
---
## What goes wrong

The presets don't show up in Companion.

## Bad

```ts
{ type: 'button', category: 'Inputs', name: 'Input 1' }
```

## Good

```ts
{ type: 'simple', name: 'Input 1' }
```

The structure decides the section. From API 2.1, `layered` and `alternatives` are allowed too. `type: 'text'` is gone: use the name or description of a section.

## Not a finding

`type: 'simple'` without a `category`. Never suggest going back to `button`.

## How to fix

Change the type and move the grouping into the structure.
