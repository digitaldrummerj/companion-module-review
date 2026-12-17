---
title: Fields use isVisibleExpression
severity: low
check: ai
group: api
applies: { api: ">=1.12 <2" }
---
## What goes wrong

Nothing today. `isVisible` functions stop working in API 2, so the field would always show.

## Bad

```ts
isVisible: (options) => options.mode === 'manual'
```

## Good

```ts
isVisibleExpression: '$(options:mode) == "manual"'
```

## How to check

Report one finding for all fields.

## How to fix

Replace the function with an expression.
