---
title: The settings page uses the normal layout
severity: medium
check: ai
group: api
applies: { api: ">=1.14 <2" }
covers: whole-module
---
## What goes wrong

Companion will remove this way back to the old layout, and the page can then look wrong.

## Bad

```ts
this.instanceOptions.disableNewConfigLayout = true
```

## Good

The settings page looks right without it.

## How to fix

Remove the line and check the settings page.
