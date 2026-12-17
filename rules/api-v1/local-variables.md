---
title: Options that take local variables support them
severity: medium
check: ai
group: api
applies: { api: ">=1.8 <2" }
---
## What goes wrong

`$(this:row)` or `$(local:name)` in an option isn't replaced.

## Bad

The module mentions `$(local:…)` and reads the option with `self.parseVariablesInString()`.

## Good

`useVariables: { local: true }` on the option, and `context.parseVariablesInString()` in the callback.

## How to check

Only when the source has `$(this:`, `$(local:` or `useVariables: { local: true }`.

## How to fix

Change the option and the callback as shown.
