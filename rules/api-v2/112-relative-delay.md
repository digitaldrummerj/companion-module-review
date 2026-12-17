---
title: Presets don't set relativeDelay
severity: high
check: script-then-ai
group: api
applies: { api: ">=2.0" }
from: V1-RELATIVEDELAY
---
## What goes wrong

The setting is gone and every delay is relative now, so a preset made for absolute delays runs at the wrong time.

## Good

Delays count from the action before.

## How to fix

Remove the setting and check the delays.
