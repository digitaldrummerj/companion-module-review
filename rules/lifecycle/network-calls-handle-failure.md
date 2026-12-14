---
title: Failed requests don't crash the module
severity: high
check: ai
group: lifecycle
---
## What goes wrong

One failed request, for example while the device restarts, ends the module's process. Every button stops until Companion starts it again.

## Bad

```ts
setInterval(() => this.fetchState(), 5000) // fetchState can reject and nobody catches it
```

## Good

```ts
setInterval(() => {
	this.fetchState().catch((e) => this.log('warn', `Status request failed: ${e}`))
}, 5000)
```

## Not a finding

Errors inside an action callback (Companion catches and logs those), errors that are already caught, and failures that can't realistically happen.

## How to fix

Catch the error where the request starts, and log it or update the status.
