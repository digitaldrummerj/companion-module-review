---
title: Source code is under src/
severity: critical
check: script
from: SRC-AT-ROOT
combine: true
headline: Source files sit outside src/
---
## What goes wrong

People looking for the module's code look in `src/`, and the shared lint and build settings only cover that folder.

## Bad

`main.js` and `actions.js` in the top folder.

## Good

`src/main.js` and `src/actions.js`.

## Not a finding

Tool settings in the top folder, such as `vitest.config.ts`.

## How to fix

Move the files to `src/`, then update `main` in `package.json` and `runtime.entrypoint` in `companion/manifest.json`.
