---
title: The template's .github files are there
severity: medium
check: script
from: { check: FILE-MISSING, files: ".github/**" }
combine: true
headline: Template files for GitHub are missing
---
## What goes wrong

Without the template's workflows, GitHub doesn't check the module on every push, so a broken build shows up only after submission.

## Good

`.github/workflows/` holds the same workflow files as the template. Issue templates are the maintainer's choice and never reported.

## How to fix

Copy the missing files from the template.
