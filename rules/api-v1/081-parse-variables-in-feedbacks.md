---
title: Feedbacks read variables through their context
severity: medium
check: ai
group: api
applies: { api: ">=1.8 <2" }
---
## What goes wrong

A button that depends on a variable doesn't change when the variable changes.

## Bad

```ts
callback: async (feedback) => {
	const name = await self.parseVariablesInString(feedback.options.name)
```

## Good

```ts
callback: async (feedback, context) => {
	const name = await context.parseVariablesInString(feedback.options.name)
```

## Not a finding

`self.parseVariablesInString()` in an action that uses global or custom variables. That works.

## How to fix

Use the second argument of the callback.
