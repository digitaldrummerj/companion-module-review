---
title: The module is laid out like its template
severity: high
check: ai
group: definitions
covers: whole-module
---
## What goes wrong

A module that is built differently from its template is harder to troubleshoot and to take over, even when users notice nothing.

## Bad

- An API 2.1 JavaScript module written as CommonJS (`module.exports`) behind a small `.mjs` file.
- Upgrade scripts, actions, feedbacks and variables all inside `main.ts`.

## Good

The same module format and the same separate files as the template for this API version:

- API 2.1 JavaScript, and API 2.0 and later TypeScript: ES modules with `export default class ModuleInstance`.
- API 1.x TypeScript: an ES module that calls `runEntrypoint(ModuleInstance, UpgradeScripts)`.
- API 1.x JavaScript: CommonJS with `require` and `runEntrypoint`.
- API 2.0 JavaScript: an ES module with `export default class`, or CommonJS with `module.exports = class`. The template for this version still calls `runEntrypoint`, which base 2.0 removed, so don't compare with it here.
- `upgrades`, `actions`, `feedbacks` and `variables` in their own files. TypeScript templates also have `config` and `presets`.

## Not a finding

- Extra files or folders the module adds, or splitting a file further.
- A different name for the main file, as long as `package.json` and the manifest agree.

## How to check

Compare with the template folder named in the facts. Point at the module's lines and say what the template has instead.

## How to fix

Move the code into the files the template uses.
