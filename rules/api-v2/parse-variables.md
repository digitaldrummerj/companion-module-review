---
title: parseVariablesInString is gone
severity: critical
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: V1-PARSEVARIABLES
covers: whole-module
---
## What goes wrong

The action fails with an error as soon as a user presses the button.

## Bad

```ts
const path = await context.parseVariablesInString(action.options.path)
```

## Good

```ts
const path = action.options.path // Companion already replaced the variables
```

## How to check

The module's own function with the same name is fine.

## How to fix

Remove the call. Keep `useVariables: true` on text options.
