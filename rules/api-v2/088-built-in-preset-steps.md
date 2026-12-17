---
title: Presets use Companion's own wait and logic
severity: medium
check: ai
group: api
applies: { api: ">=2.1" }
---
## What goes wrong

Users see extra actions that only copy what Companion already does.

## Bad

The module has its own "Wait" action for its presets.

## Good

`internal:wait`, `internal:logicIf` and the other built-in steps.

## How to check

Only when the module adds such an action.

## How to fix

Use the built-in step in the presets.
