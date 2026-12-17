---
title: A first release has feedbacks that show the device's state
severity: high
check: ai
group: definitions
applies: { release: first-stable }
covers: whole-module
---
## What goes wrong

Users can't make a button show what the device is doing, for example which input is live or whether it's muted.

## Bad

```ts
this.setFeedbackDefinitions({})
```

## Good

At least one feedback for a state the module already knows, such as the selected input, playing, muted or recording.

## Not a finding

- A module that has at least one feedback, even if it could have more.
- An existing feedback that shows whether the device is connected.

## How to check

Suggest a state the module already tracks. Never suggest a "connected" feedback: Companion already shows that.

## How to fix

Add a feedback for a state the module already receives from the device.
