---
title: .prettierignore matches the template
severity: critical
check: script
from: { check: CONFIG-DIFF, files: .prettierignore }
headline: .prettierignore differs from the template
---
## What goes wrong

Files listed here are never formatted. Hand-written code that is listed drifts away from the shared style.

## Bad

`src/actions.ts` is listed, or a line from the template is gone.

## Good

Every line from the template is there.

## Not a finding

- Extra lines for generated files, such as `dist/`, `pkg/` or a generated source file.
- Different comments or blank lines.

To accept other lines for one module, add them to `allow` in that module's settings file.

## How to fix

Put back the template's lines, and remove lines that hide hand-written code.
