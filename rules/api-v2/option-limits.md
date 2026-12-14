---
title: Option limits fit the values people use
severity: high
check: ai
group: api
applies: { api: ">=2.0" }
---
## What goes wrong

A button whose value comes from an expression does nothing, because Companion rejects the value.

## Bad

`max: 100` for a channel number on a device with 128 channels, or a dropdown that doesn't accept a value the module itself offers elsewhere.

## Good

`min` and `max` cover every real value. `clampValues: true` or `allowCustom: true` where other values make sense.

## Not a finding

A limit that only a guess about the device contradicts.

## How to fix

Correct the limits or allow other values.
