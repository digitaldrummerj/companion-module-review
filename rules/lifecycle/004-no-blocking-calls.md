---
title: Nothing blocks the module while it waits
severity: high
check: ai
group: lifecycle
---
## What goes wrong

Every button of this connection freezes while one command waits for the device.

## Bad

```ts
const reply = execSync(`curl http://${host}/status`)
```

## Good

```ts
const reply = await fetch(`http://${host}/status`)
```

## Not a finding

Small files read once at startup.

## How to fix

Use the asynchronous version.
