---
title: The manifest's runtime settings match the template
severity: critical
check: script
from: MAN-RUNTIME
headline: The manifest's runtime settings are wrong
---
## What goes wrong

Companion starts the module with these settings. With the wrong ones it doesn't start, or starts on the wrong Node version.

## Bad

`"type": "node26"` in an API 2.0 module. Node 26 needs API 2.1 or later, or `@companion-module/base` 1.15.0 or later on API 1.x (Companion 5.1.2+).

## Good

`runtime` has the template's `type` and `api`, and `entrypoint` names a file that exists. An API 1.x module on base 1.15.0 or later may also use `"type": "node26"`.

## Not a finding

`"apiVersion": "0.0.0"` and `"version": "0.0.0"`. The release build fills them in.

## How to fix

Use the template's values.
