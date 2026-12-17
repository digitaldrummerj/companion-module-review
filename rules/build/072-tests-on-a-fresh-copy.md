---
title: Tests run on a fresh copy
severity: high
check: ai
group: definitions
covers: whole-module
---
## What goes wrong

Anyone who downloads the module and runs its tests gets an error, although they pass for the maintainer.

## Bad

A test imports `src/generated/commands.ts`, which is ignored by git and only created by `yarn build`.

## Good

The `test` script creates the file first, or the test setup does.

## Not a finding

Missing tests or the quality of tests.

## How to check

Look at what the test files import and compare it with `.gitignore`. Yarn 4 doesn't run `pretest`.

## How to fix

Generate the file in the `test` script, or in the test setup.
