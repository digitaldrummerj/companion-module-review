---
title: Variable definitions are an object
severity: critical
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: V1-VARDEFS-ARRAY
covers: whole-module
---
## What goes wrong

The module's variables don't show up in Companion.

## Bad

```ts
this.setVariableDefinitions([{ variableId: 'input', name: 'Input' }])
```

## Good

```ts
this.setVariableDefinitions({ input: { name: 'Input' } })
```

## How to fix

Use the variable id as the key.
