---
title: Options aren't parsed twice
severity: medium
check: ai
group: api
applies: { api: ">=1.13 <2" }
---
## What goes wrong

Nothing users notice. Companion already replaces the variables before the callback runs, so the extra call is confusing.

## Bad

```ts
const text = await self.parseVariablesInString(event.options.text) // text has useVariables
```

## Good

```ts
const text = event.options.text
```

## Not a finding

`context.parseVariablesInString()` for local variables.

## How to fix

Remove the call.
