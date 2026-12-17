---
title: package.json uses the template's commands and version styles
severity: high
check: ai
group: definitions
covers: whole-module
---
## What goes wrong

The module is built or installed differently from every other Companion module, so problems are harder to trace.

## Bad

```json
"package": "companion-module-build --prerelease"
```

The portal's "Is Prerelease" checkbox marks a beta, not the build command.

## Good

- The template's scripts run the template's commands.
- `engines` has the template's `yarn` entry.
- Versions are written the template's way (`~` or `^` where the template has them, exact where it is exact).

## Not a finding

- Extra scripts and extra dependencies.
- `engines.node` and other Node versions; another rule covers them.
- A base version range for a newer API version than the template's.

## How to check

Compare `package.json` with the template's `package.json`, value by value.

## How to fix

Use the template's value.
