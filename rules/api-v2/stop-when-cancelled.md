---
title: Long actions stop when the user cancels
severity: medium
check: ai
group: api
applies: { api: ">=2.1" }
---
## What goes wrong

A user stops a button and the action keeps running.

## Bad

```ts
callback: async () => { await fetch(url) } // can take a minute
```

## Good

```ts
callback: async (_action, context) => { await fetch(url, { signal: context.signal }) }
```

## Not a finding

Short actions.

## How to fix

Pass on `context.signal`.
