---
title: runEntrypoint is gone
severity: critical
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: V1-RUNENTRYPOINT
covers: whole-module
---
## What goes wrong

Companion can't load the module.

## Bad

```ts
runEntrypoint(ModuleInstance, UpgradeScripts)
```

## Good

```ts
export default class ModuleInstance extends InstanceBase<ModuleSchema> {}
export { UpgradeScripts }
```

## How to fix

Export the class as default and `UpgradeScripts` by name.
