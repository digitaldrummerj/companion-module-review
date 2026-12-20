---
title: The Node version matches the template everywhere
severity: varies
check: script
from: NODE-VERSION
headline: The module doesn't use its template's Node version everywhere
---
## What goes wrong

The module runs, builds or is checked on a different Node version than the template for its API version. Something that works for the maintainer can then fail for users.

## Bad

An API 2.1 module with `"type": "node22"` in its manifest, or a workflow that still uses Node 22. An API 1.x module on `"type": "node26"` whose `engines.node` still says `^22`.

## Good

API 1.x and 2.0 use Node 22. API 2.1 and later use Node 26. From `@companion-module/base` 1.15.0 (Companion 5.1.2+), an API 1.x module may use Node 26 instead, though its template stays on Node 22; then it needs `@companion-module/tools` 2.9.0 or later. Whichever it is, the same version in all of these places:

- `runtime.type` in `companion/manifest.json`
- `engines.node` and `@types/node` in `package.json`
- the preset in `tsconfig.build.json`
- `node-version` in every workflow, including commented-out lines
- `.nvmrc` or `.node-version`, if the module has one

Critical when the manifest is behind, high for the other places.

## How to fix

Update every place listed above to the value the finding names: the template's, or Node 26's for an API 1.x module on Node 26.
