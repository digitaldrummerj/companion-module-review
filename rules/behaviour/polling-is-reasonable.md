---
title: The module doesn't ask too often
severity: medium
check: ai
group: behaviour
---
## What goes wrong

The module keeps the device or the computer busy and slows down other connections.

## Bad

A request every 10 ms, or a loop that checks a value without waiting.

## Good

A sensible interval, or updates the device sends by itself.

## Not a finding

Requests that can overlap when the device is slow, and the exact interval the maintainer chose.

## How to fix

Use a longer interval, or let the user choose it.
