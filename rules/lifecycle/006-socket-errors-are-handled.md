---
title: Socket errors are handled
severity: high
check: ai
group: lifecycle
applies: { protocols: [TCP, UDP, WebSocket, OSC] }
---
## What goes wrong

When the device refuses the connection or goes away, the whole module crashes instead of showing that it's disconnected.

## Bad

```ts
const socket = net.createConnection(port, host)
socket.on('data', (d) => this.onData(d))
// no 'error' handler: Node ends the process
```

## Good

```ts
socket.on('error', (e) => this.updateStatus(InstanceStatus.ConnectionFailure, e.message))
```

## Not a finding

A crash that only happens while the connection is being removed or its settings are saved. Companion restarts the module.

## How to fix

Add an `error` handler that updates the status.
