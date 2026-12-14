---
title: Text options still accept variables
severity: high
check: ai
group: api
applies: { api: ">=2.0" }
---
## What goes wrong

`$(internal:time_hms)` in a text option is sent to the device as it is, although it worked in the version before.

## Bad

```ts
{ type: 'textinput', id: 'path', label: 'Path' } // was parsed with parseVariablesInString before
```

## Good

```ts
{ type: 'textinput', id: 'path', label: 'Path', useVariables: true }
```

## How to check

Look at text options whose callback used to parse variables.

## How to fix

Add `useVariables: true`.
