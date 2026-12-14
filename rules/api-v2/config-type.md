---
title: Settings are a plain type
severity: high
check: ai
group: api
applies: { api: ">=2.0", language: ts }
---
## What goes wrong

The module doesn't build, or the type only passes because of a cast.

## Bad

```ts
export interface ModuleConfig { host: string }
```

## Good

```ts
export type ModuleConfig = { host: string }
```

## Not a finding

A build error that the build check already reports.

## How to fix

Use `type` instead of `interface`.
