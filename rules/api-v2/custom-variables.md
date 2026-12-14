---
title: Actions return a result instead of setting custom variables
severity: high
check: script-then-ai
group: api
applies: { api: ">=2.1" }
from: SETCUSTOMVAR-DEPRECATED
---
## What goes wrong

Nothing today. The function is on its way out, and buttons that use it would stop working.

## Bad

```ts
await context.setCustomVariableValue(action.options.target, value)
```

## Good

```ts
hasResult: true,
callback: async () => value,
```

## How to check

`CreateUseActionResultStoreUpgradeScript` (base 2.1.1 and later) moves existing buttons over.

## How to fix

Return the value and add the upgrade script.
