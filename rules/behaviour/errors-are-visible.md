---
title: Users can see when something fails
severity: medium
check: ai
group: behaviour
---
## What goes wrong

A command fails and the user sees nothing: no status, no log line.

## Bad

```ts
try {
	await this.send(cmd)
} catch {}
```

## Good

```ts
} catch (e) {
	this.log('error', `Could not send "${cmd}": ${e}`)
}
```

## Not a finding

Cleanup code where a failure doesn't matter.

## How to fix

Log the error, or update the status when the connection is the problem.
