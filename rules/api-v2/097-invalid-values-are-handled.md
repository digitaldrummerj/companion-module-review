---
title: allowInvalidValues is only used when the code can handle it
severity: high
check: ai
group: api
applies: { api: ">=2.0" }
---
## What goes wrong

A wrong value reaches the device or causes an error.

## Bad

`allowInvalidValues: true` and a callback that uses the value without checking it.

## Good

The callback checks the value first.

## How to fix

Check the value, or remove the setting.
