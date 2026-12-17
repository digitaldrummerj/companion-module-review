---
title: destroy() stops everything the module started
severity: high
check: ai
group: lifecycle
---
## What goes wrong

After a user disables or deletes the connection, the module keeps working in the background. The device can see a client that nobody owns, and timers keep sending commands.

## Bad

```ts
async init(config) {
	this.poll = setInterval(() => this.requestStatus(), 1000)
}
async destroy() {
	this.socket?.destroy()
	// this.poll is never cleared
}
```

## Good

```ts
async destroy() {
	clearInterval(this.poll)
	clearTimeout(this.reconnectTimer)
	this.socket?.destroy()
}
```

## Not a finding

- "Goodbye", logout or unsubscribe messages that fail because the device can't be reached.
- An error or crash that only happens while the connection is being removed and is still connecting.

## How to check

List every timer, interval, socket, listener, browser and child process the module starts, then look for each one in `destroy()`. Companion ends the module's process after `destroy()`; that doesn't make a leak acceptable.

## How to fix

Stop it in `destroy()`.
