---
title: Lists in actions and feedbacks follow the device
severity: medium
check: ai
group: definitions
---
## What goes wrong

A user adds a feedback and its list is empty or old, although the action's list on the same button is right.

## Bad

```ts
case 'sessions':
	this.sessions = msg.list
	this.updateActions() // feedbacks use the same list and aren't rebuilt
```

## Good

```ts
	this.updateActions()
	this.updateFeedbacks()
```

## How to fix

Rebuild every definition that uses the list.
