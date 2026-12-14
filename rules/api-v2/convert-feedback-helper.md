---
title: The feedback upgrade helper isn't used
severity: high
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: BOOL-FEEDBACK-HELPER-BUG
---
## What goes wrong

After the update, buttons lose the colours users chose for a feedback.

## Bad

```ts
CreateConvertToBooleanFeedbackUpgradeScript({ tally: true })
```

## Good

The module's own script that copies the plain value into the style.

## How to check

The helper copies the wrapped option into the style. This was seen in base 2.1.3.

## How to fix

Write the conversion in the module and read `.value`.
