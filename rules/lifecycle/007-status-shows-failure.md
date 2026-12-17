---
title: The status shows when the connection fails
severity: medium
check: ai
group: lifecycle
---
## What goes wrong

The connection stays green, or on "Connecting", although the device can't be reached. The user looks for the problem in the wrong place.

## Bad

```ts
socket.on('error', (e) => this.log('error', e.message)) // status stays Ok
```

## Good

```ts
socket.on('error', (e) => this.updateStatus(InstanceStatus.ConnectionFailure, e.message))
```

## Not a finding

- The status changing back and forth for a moment while reconnecting.
- How often the module retries, or that it never gives up.
- A connection that doesn't come back by itself after the device restarts.
- Missing timeouts, and old values shown while the device is away.

## How to fix

Set the status in the failure path too.
