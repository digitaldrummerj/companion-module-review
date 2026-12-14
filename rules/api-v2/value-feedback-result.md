---
title: Value feedbacks say what they return
severity: critical
check: ai
group: api
applies: { api: ">=2.2", language: ts }
---
## What goes wrong

The module doesn't build.

## Bad

```ts
level: { type: 'value', options: {} }
```

## Good

```ts
level: { type: 'value', options: {}, result: number }
```

## Not a finding

A build error that the build check already reports.

## How to fix

Add `result` to the feedback's schema.
