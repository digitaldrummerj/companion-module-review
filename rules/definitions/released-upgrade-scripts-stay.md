---
title: Released upgrade scripts aren't edited
severity: medium
check: ai
group: definitions
applies: { release: update }
---
## What goes wrong

Companion runs each upgrade script once per connection. Users who already have the previous version never get the edited part.

## Bad

A fix added inside the first script, which was already released.

## Good

A new script added at the end of `UpgradeScripts`.

## How to check

Look at the diff of the upgrade file. If the missed change stops buttons from working, use high.

## How to fix

Put the old script back and add the fix as a new one at the end.
