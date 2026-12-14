---
title: Required text uses minLength
severity: high
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: V1-REQUIRED
---
## What goes wrong

Users can leave a required field empty without a warning.

## Bad

```ts
{ type: 'textinput', id: 'name', required: true }
```

## Good

```ts
{ type: 'textinput', id: 'name', minLength: 1 }
```

## How to check

Only for `textinput`. `required: true` in the module's own objects is fine.

## How to fix

Use `minLength: 1`.
