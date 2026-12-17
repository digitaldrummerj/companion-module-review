---
title: useVariables is only on text options
severity: low
check: ai
group: api
applies: { api: ">=2.0", language: js }
---
## What goes wrong

Nothing. The setting has no effect on this kind of field.

## Bad

```js
{ type: 'number', id: 'level', useVariables: true }
```

## Good

```js
{ type: 'number', id: 'level' }
```

## Not a finding

That variables "don't work" on the field. They do, through the expression button.

## How to fix

Remove the setting.
