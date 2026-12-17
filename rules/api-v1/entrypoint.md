---
title: The module starts with runEntrypoint
severity: critical
check: ai
group: api
applies: { api: "1.x" }
covers: whole-module
---
## What goes wrong

Companion can't start the module.

## Bad

The main file only exports the class.

## Good

```ts
runEntrypoint(ModuleInstance, UpgradeScripts)
```

At the end of the main file. `UpgradeScripts` is an array, empty if there's nothing to upgrade.

## How to fix

Add the call at the end of the main file.
