---
title: The InputValue type is gone
severity: high
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: V1-INPUTVALUE
---
## What goes wrong

A TypeScript module doesn't build.

## Bad

`InputValue`

## Good

`JsonValue`

## How to fix

Replace the type.
