---
title: Memory doesn't keep growing
severity: high
check: ai
group: behaviour
---
## What goes wrong

The module gets slower over days of use and finally crashes, often in the middle of a show.

## Bad

```ts
connect() {
	this.client.on('message', this.onMessage) // added again on every reconnect
}
```

## Good

Listeners are added once, or removed before they're added again. Queues and logs have a limit.

## How to fix

Remove the old listener first, or limit the size.
