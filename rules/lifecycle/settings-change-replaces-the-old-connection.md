---
title: Saving the settings replaces the old connection
severity: high
check: ai
group: lifecycle
---
## What goes wrong

Each time a user saves the connection's settings, another timer or socket runs next to the old one. Commands are sent twice, or the module keeps talking to the old address.

## Bad

```ts
async configUpdated(config) {
	this.config = config
	this.connect() // the old socket and poll timer keep running
}
```

## Good

```ts
async configUpdated(config) {
	this.config = config
	this.disconnect() // clears timers, closes the socket
	this.connect()
}
```

## Not a finding

- Saving the settings while a request is under way.
- Late events from the old socket.
- Rebuilding actions and feedbacks on every save. That is the normal pattern.

## How to check

Follow `configUpdated()` and every reconnect path to the code that starts timers, sockets and listeners.

## How to fix

Stop and close the old ones before starting new ones.
