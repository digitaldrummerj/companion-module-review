---
title: Stored results have somewhere to go
severity: high
check: ai
group: api
applies: { api: ">=2.2" }
---
## What goes wrong

The preset runs, but the value it should show stays empty.

## Bad

`storeResult: { type: 'local-variable', variableName: 'volume' }` with no `volume` in `localVariables`.

## Good

A `simple` local variable with the same name, and an action with `hasResult: true`.

## How to fix

Add the local variable or correct the name.
