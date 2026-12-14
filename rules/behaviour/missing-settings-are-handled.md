---
title: Empty settings are handled
severity: medium
check: ai
group: behaviour
---
## What goes wrong

A new connection, or one with an empty field, shows a confusing error or tries to connect to "undefined".

## Bad

```ts
this.socket = new TCPHelper(config.host, config.port)
```

## Good

```ts
if (!config.host) {
	this.updateStatus(InstanceStatus.BadConfig, 'Enter the device address')
	return
}
```

## Not a finding

Settings that can't be empty because the field has a default and a pattern.

## How to fix

Check the setting and use `InstanceStatus.BadConfig` with a clear message.
