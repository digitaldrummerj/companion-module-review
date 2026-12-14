---
title: Dropdown values are easy to type
severity: medium
check: ai
group: api
applies: { api: ">=2.0" }
---
## What goes wrong

Users who write an expression have to know cryptic values.

## Bad

```ts
{ id: 'ch1=0', label: 'Mute' }
```

## Good

```ts
{ id: 'mute', label: 'Mute' }
```

## Not a finding

Ids in a released module, unless this release changes them anyway. Changing them needs an upgrade script.

## How to check

Report one finding for all dropdowns.

## How to fix

Use short words and translate them to the device's value in the callback.
