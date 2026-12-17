---
title: .gitignore has every line of the template
severity: critical
check: script
from: { check: CONFIG-DIFF, files: .gitignore }
headline: .gitignore is missing lines from the template
---
## What goes wrong

Build output and installed packages can get committed by accident and end up in the release.

## Good

Every line from the template is there. Extra lines are fine.

## How to fix

Add the missing lines.
