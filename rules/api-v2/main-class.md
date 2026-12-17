---
title: The main class has the API 2 shape
severity: critical
check: ai
group: api
applies: { api: ">=2.0" }
covers: whole-module
---
## What goes wrong

Companion can't load the module, or passes the settings to the wrong place.

## Bad

```ts
class ModuleInstance extends InstanceBase<ModuleConfig> {}
```

## Good

```ts
export default class ModuleInstance extends InstanceBase<ModuleSchema> {
	async init(config, isFirstInit, secrets) {}
	async configUpdated(config, secrets) {}
	async destroy() {}
	getConfigFields() {}
}
```

`ModuleSchema` has `config`, `secrets`, `actions`, `feedbacks` and `variables`.

## Not a finding

Leaving out arguments at the end, and `module.exports = class …` in a CommonJS module.

## How to fix

Change the class as shown.
