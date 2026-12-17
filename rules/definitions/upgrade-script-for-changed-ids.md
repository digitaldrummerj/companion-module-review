---
title: Existing buttons keep working after an update
severity: high
check: ai
group: definitions
applies: { release: update }
---
## What goes wrong

After the update, buttons that users already made stop working or show empty options.

## Bad

An action id changes from `set_input` to `select_input`, or an option id changes, and there's no upgrade script.

## Good

```ts
export const UpgradeScripts = [
	(_context, props) => ({
		updatedConfig: null,
		updatedActions: props.actions.filter((a) => a.actionId === 'set_input').map((a) => ({ ...a, actionId: 'select_input' })),
		updatedFeedbacks: [],
	}),
]
```

## Not a finding

New actions and options with a default, changed labels, and a first release.

## How to check

Compare the action, feedback, option and config ids in the diff. A changed type or meaning of a saved value counts too.

## How to fix

Add an upgrade script at the end of the list.
