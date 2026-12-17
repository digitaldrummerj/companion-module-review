---
title: A new module has no legacy ids
severity: high
check: script
applies: { release: new }
from: MAN-LEGACYIDS
headline: A new module lists legacy ids
---
## What goes wrong

Companion moves connections of any module with that id over to this one. A module that was never published replaces nothing, so it would take over connections that aren't its own.

## Good

`"legacyIds": []`

## How to fix

Empty the list.
