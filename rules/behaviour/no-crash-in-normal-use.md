---
title: Normal use doesn't crash the module
severity: high
check: ai
group: behaviour
---
## What goes wrong

Something a user does in normal use ends the module's process, and every button of this connection stops.

## Bad

```ts
this.devices.find((d) => d.id === id).name // no device with that id yet
```

## Good

```ts
this.devices.find((d) => d.id === id)?.name ?? 'Unknown'
```

## Not a finding

Errors inside action callbacks that Companion catches. If the button then does nothing, report that instead, with the right severity.

## How to check

Name the steps that lead to it. If no realistic steps exist, don't report it.

## How to fix

Handle the missing value.
