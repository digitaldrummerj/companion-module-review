---
title: The manifest names a real maintainer
severity: critical
check: script
from: [MAN-MAINT, MAN-PLACEHOLDER]
headline: The manifest doesn't name a maintainer
---
## What goes wrong

Users and Bitfocus can't tell who looks after the module.

## Bad

`"name": "Your name"`

## Good

At least one real name.

## Not a finding

An empty email address.

## How to fix

Fill in `maintainers` in `companion/manifest.json`.
