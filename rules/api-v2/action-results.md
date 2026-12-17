---
title: Actions that return a result say so
severity: critical
check: ai
group: api
applies: { api: ">=2.1" }
---
## What goes wrong

The result never reaches the user's button, or the module doesn't build.

## Bad

`hasResult: true` with a callback that returns nothing.

## Good

`hasResult: true`, a `result` type in the action's schema, and a callback that returns it.

## How to fix

Add the missing part.
