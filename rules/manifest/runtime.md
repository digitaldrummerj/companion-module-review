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

`"type": "node26"` in an API 2.0 module. Node 26 needs API 2.1 or later.

## Good

`runtime` has the template's `type` and `api`, and `entrypoint` names a file that exists.

## Not a finding

`"apiVersion": "0.0.0"` and `"version": "0.0.0"`. The release build fills them in.

## How to fix

Use the template's values.
