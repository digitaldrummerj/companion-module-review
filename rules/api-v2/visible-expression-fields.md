---
title: Visibility depends on fields with a fixed value
severity: high
check: ai
group: api
applies: { api: ">=2.0" }
---
## What goes wrong

When a user switches the other field to an expression, this field shows or hides wrongly.

## Bad

```ts
{ type: 'dropdown', id: 'mode', … },
{ id: 'value', isVisibleExpression: '$(options:mode) == "manual"' }
```

## Good

`mode` has `disableAutoExpression: true`.

## How to check

Only options of actions and feedbacks. Settings fields don't have expressions.

## How to fix

Add `disableAutoExpression: true` to the field that the expression reads.
