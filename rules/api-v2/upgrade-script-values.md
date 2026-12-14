---
title: Upgrade scripts read and write wrapped values
severity: critical
check: ai
group: api
applies: { api: ">=2.0" }
---
## What goes wrong

After the update, a button stops working until the user opens it and enters the option again. Companion logs "Failed to parse action options".

## Bad

```ts
action.options.level = Number(action.options.level) * 100
```

## Good

```ts
const level = action.options.level
if (level && !level.isExpression) {
	action.options.level = { isExpression: false, value: Number(level.value) * 100 }
}
```

## How to check

In API 2, every option and a feedback's `isInverted` arrive as `{ isExpression, value }`, also options saved by an API 1 version of the module. Companion stores what the script returns without changing it.

## How to fix

Read `.value`, leave expressions alone, and write the same shape back.
