---
title: Subscriptions list the options to watch
severity: high
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: V1-OPTIONS-IGNORE
---
## What goes wrong

The old setting has no effect, so every small change of an option starts the subscription again.

## Bad

```ts
optionsToIgnoreForSubscribe: ['level']
```

## Good

```ts
optionsToMonitorForSubscribe: ['channel']
```

## How to fix

List the options that matter instead of the ones that don't.
