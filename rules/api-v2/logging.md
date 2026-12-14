---
title: Messages go to Companion's log
severity: medium
check: ai
group: api
applies: { api: ">=2.0" }
---
## What goes wrong

Users don't see messages that would help them find a problem.

## Bad

```ts
console.log('Connection lost')
```

## Good

```ts
this.log('warn', 'Connection lost')
```

## How to check

Report one finding for all places.

## How to fix

Use `this.log` or `createModuleLogger`.
