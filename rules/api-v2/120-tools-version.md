---
title: The build tools are new enough
severity: critical
check: ai
group: api
applies: { api: ">=2.0" }
covers: whole-module
---
## What goes wrong

The release build fails or makes a package Companion can't load.

## Bad

`"@companion-module/tools": "^2.1.0"`, resolved below 2.7.1.

## Good

2.7.1 or later. API 2.1 modules on Node 26 need 3.1 or later.

## How to check

Use the resolved version in `yarn.lock`.

## How to fix

Update `@companion-module/tools` to the template's version.
