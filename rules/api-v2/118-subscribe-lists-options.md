---
title: Actions with subscribe list the options to watch
severity: critical
check: script-then-ai
group: api
applies: { api: ">=2.1" }
from: SUBSCRIBE-NO-MONITOR
covers: whole-module
---
## What goes wrong

A TypeScript module doesn't build. In a JavaScript module, every change of an option starts the subscription again.

## Bad

```ts
set_level: { options, subscribe: …, callback: … }
```

## Good

```ts
set_level: { options, optionsToMonitorForSubscribe: ['channel'], subscribe: …, callback: … }
```

Without `subscribe`, leave the setting out.

## How to check

High for a JavaScript module.

## How to fix

Add the options that should start the subscription again.
