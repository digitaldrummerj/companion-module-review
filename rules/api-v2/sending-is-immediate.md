---
title: The code doesn't wait for send()
severity: high
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: HELPER-SEND-AWAIT
---
## What goes wrong

A failed send isn't noticed, and the next command can go out too early.

## Bad

```ts
try {
	await this.socket.send(cmd)
} catch (e) { … } // never runs
```

## Good

```ts
await this.socket.sendAsync(cmd)
```

## How to check

Only `TCPHelper`, `UDPHelper` and `TelnetHelper` from the base package. Low when nothing depends on the result.

## How to fix

Use `sendAsync()` when the result matters, otherwise remove `await`.
