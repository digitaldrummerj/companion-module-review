---
title: .yarnrc.yml has the template's settings
severity: critical
check: script
from: { check: CONFIG-DIFF, files: .yarnrc.yml }
headline: .yarnrc.yml differs from the template
---
## What goes wrong

These settings protect everyone who builds the module: they stop packages from running install scripts and hold back packages published in the last few days.

## Bad

```yaml
nodeLinker: node-modules
enableScripts: true
```

## Good

```yaml
enableScripts: false
nodeLinker: node-modules
npmMinimalAgeGate: 3d
```

The latest template decides the exact keys, also for modules on an older API version. Order, quotes and comments don't matter.

## How to fix

Use the template's keys and values. If a package needs its install script, keep `enableScripts: false` and allow only that package in `package.json`, then commit the changed `yarn.lock`:

```json
"dependenciesMeta": { "@julusian/midi": { "built": true } }
```
