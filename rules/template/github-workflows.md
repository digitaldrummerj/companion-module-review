---
title: .github workflows match the template
severity: high
check: script
from: { check: CONFIG-DIFF, files: ".github/**" }
headline: "{file} differs from the template"
---
## What goes wrong

Bitfocus keeps these workflows the same in every module. A changed one can skip checks that the release depends on.

## Bad

- A `release.yaml` that no longer calls the shared `bitfocus/actions` module checks.
- Extra permissions, other action versions, or an added code-coverage job in `node.yaml`.

## Good

The lines that run are the same as the template's.

## Not a finding

- Different comments or indentation.
- Turning on something the template ships commented out: the `test:` job in `node.yaml`, or `upload-artifact: true`.
- Leaving out the parts that only matter in the template repository: the `if:` line about `companion-module-template-`, and the "For template repository" step in `node.yaml`.
- Missing or changed issue templates.

## How to fix

Copy the file from the template again.
