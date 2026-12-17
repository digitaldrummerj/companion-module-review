---
title: The module has the methods Companion calls
severity: critical
check: ai
group: api
applies: { api: "1.x" }
covers: whole-module
---
## What goes wrong

Companion can't start the connection, save its settings or stop it.

## Good

`init()`, `destroy()`, `configUpdated()` and `getConfigFields()` all exist and do their job.

## How to check

`configUpdated()` must apply the new settings without a restart.

## How to fix

Add the missing method.
