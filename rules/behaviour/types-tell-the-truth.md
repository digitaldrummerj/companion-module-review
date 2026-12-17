---
title: Type casts don't hide mistakes
severity: low
check: ai
group: behaviour
applies: { language: ts }
---
## What goes wrong

Nothing users notice today. TypeScript can no longer warn about a real mistake here.

## Bad

```ts
const state = reply as unknown as DeviceState
```

## Good

A check of the fields that are used, or a type that allows for missing ones.

## Not a finding

A cast that the surrounding code makes safe.

## How to check

Report it only where a wrong value could realistically get through.

## How to fix

Check the value, or correct the type.
