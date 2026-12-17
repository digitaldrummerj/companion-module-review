---
title: Buttons update when the device changes
severity: medium
check: ai
group: definitions
---
## What goes wrong

A button keeps its old colour or text after the device changed, until something else refreshes it.

## Bad

```ts
this.muted = msg.muted
this.setVariableValues({ muted: msg.muted })
// no checkFeedbacks('mute_state')
```

## Good

```ts
this.checkFeedbacks('mute_state')
```

## Not a finding

Old values shown while the device can't be reached.

## How to fix

Call `checkFeedbacks` with the feedback ids that use the changed value.
