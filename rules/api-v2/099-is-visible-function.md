---
title: Fields are hidden with isVisibleExpression
severity: critical
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: V1-ISVISIBLE-FN
covers: whole-module
---
## What goes wrong

Users always see every field, including the ones that don't apply.

## Bad

```ts
isVisible: (options) => options.mode === 'manual'
```

## Good

```ts
isVisibleExpression: '$(options:mode) == "manual"'
```

## How to fix

Replace the function with an expression.
