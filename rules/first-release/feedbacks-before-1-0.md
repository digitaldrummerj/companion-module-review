---
title: Feedbacks are planned before version 1.0.0
severity: next
check: ai
group: definitions
applies: { version: "<1.0.0" }
covers: whole-module
---
## What goes wrong

Users can't make a button show what the device is doing. That's acceptable before 1.0.0, not after.

## Bad

No feedback definitions at all.

## Good

At least one feedback for a state the module already knows.

## How to check

Report it as "Add feedbacks before 1.0.0, so buttons can show the device's state". Never suggest a "connected" feedback.

## How to fix

Add a feedback for a state the module already receives from the device, before releasing 1.0.0.
