---
title: Every preset is in the structure
severity: medium
check: ai
group: api
applies: { api: ">=2.0" }
---
## What goes wrong

The preset exists, but users can't find it. Companion logs a warning.

## Bad

```ts
const presets = { play: {…}, stop: {…} }
const structure = [{ id: 'transport', name: 'Transport', definitions: ['play'] }] // stop is missing
```

## Good

Every preset id is listed in a section or group of the structure.

## How to fix

Add the preset to the structure, or remove it.
