---
title: The version in package.json matches the tag
severity: critical
check: script
from: PKG-VERSION
headline: The version in package.json doesn't match the tag
---
## What goes wrong

Companion shows the version from `package.json`. Users would see a different version than the one they installed, and bug reports name the wrong one.

## Good

Tag `v1.2.0` and `"version": "1.2.0"`.

## How to fix

Set `version` in `package.json` to the tag without the `v`, commit, and tag again.
