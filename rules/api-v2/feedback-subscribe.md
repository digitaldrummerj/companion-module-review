---
title: Feedbacks don't use subscribe
severity: critical
check: ai
group: api
applies: { api: ">=2.0" }
covers: whole-module
---
## What goes wrong

The feedback never asks the device for its state, so the button doesn't change.

## Bad

```ts
feedback: { subscribe: (fb) => this.watch(fb.options.id), callback: … }
```

## Good

`callback` starts the subscription. It runs when the feedback is added and after every change. `unsubscribe` still exists.

## How to fix

Move the code into `callback`, and use `previousOptions` to notice changes.
