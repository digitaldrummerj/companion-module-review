---
title: .gitattributes keeps the template's line-ending rule
severity: critical
check: script
from: { check: CONFIG-DIFF, files: .gitattributes }
headline: .gitattributes differs from the template
---
## What goes wrong

Without the template's rule, files can get Windows line endings, and every line then shows up as changed.

## Good

```text
* text=auto eol=lf
```

## Not a finding

Comments, blank lines, and extra rules that only mark files as `binary`.

## How to fix

Put back the template's rule and remove rules that change it.
