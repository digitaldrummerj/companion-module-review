---
title: The manifest asks for the permissions the module needs
severity: high
check: ai
group: api
applies: { api: ">=1.12" }
covers: whole-module
---
## What goes wrong

Companion runs the module with limited rights. Anything that needs a missing permission fails for every user, although it works while developing.

## Bad

```json
{ "permissions": { "child-process": true }, "runtime": { "type": "node22" } }
```

Companion doesn't read permissions at the top level.

## Good

```json
{ "runtime": { "type": "node22", "permissions": { "child-process": true } } }
```

## Not a finding

A missing `child-process` or `filesystem` entry next to `"native-addons": true`, which already includes both.

## How to check

Look for `worker_threads` (`worker-threads`), `child_process` (`child-process`), native add-ons such as `serialport` (`native-addons`), and reading or writing files (`filesystem`).

## How to fix

Add the permission to `runtime.permissions` in `companion/manifest.json`.
