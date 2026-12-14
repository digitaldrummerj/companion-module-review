---
title: Refreshing every feedback uses checkAllFeedbacks
severity: critical
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: V1-CHECKFEEDBACKS-NOARGS
covers: whole-module
---
## What goes wrong

Buttons don't update.

## Bad

```ts
this.checkFeedbacks()
```

## Good

```ts
this.checkAllFeedbacks()
this.checkFeedbacks('mute_state')
```

## How to fix

Use `checkAllFeedbacks()`, or name the feedbacks.
