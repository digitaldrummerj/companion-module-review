---
title: The template's development packages are there
severity: critical
check: script
from: PKG-DEVDEP
combine: true
headline: package.json is missing development packages from the template
---
## What goes wrong

Building, formatting or checking the module fails on a fresh copy.

## Good

Every development package in the template is listed.

## How to fix

Add the missing packages with `yarn add --dev`.
