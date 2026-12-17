---
title: Advanced feedbacks name what they change
severity: high
check: script-then-ai
group: api
applies: { api: ">=2.1" }
from: ADV-FEEDBACK-NO-AFFECTED
---
## What goes wrong

A TypeScript module doesn't build. Otherwise Companion logs a warning for every such feedback.

## Bad

```ts
tally: { type: 'advanced', callback: … }
```

## Good

```ts
tally: { type: 'advanced', affectedProperties: ['bgcolor', 'color'], callback: … }
```

## How to fix

Add the list, or use a yes/no or value feedback instead.
