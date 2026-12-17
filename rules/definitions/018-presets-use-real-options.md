---
title: Presets use actions and options that exist
severity: medium
check: ai
group: definitions
---
## What goes wrong

A user drags a preset onto a button and it does nothing, or shows an empty option.

## Bad

```ts
steps: [{ down: [{ actionId: 'recal', options: { prest: 1 } }], up: [] }]
```

## Good

Action ids, feedback ids and option ids match the definitions, and every option has a value.

## Not a finding

How presets look in other apps that use Companion presets.

## How to fix

Correct the id, or add the missing option.
