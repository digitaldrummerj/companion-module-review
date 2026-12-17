---
title: LICENSE has the MIT licence text
severity: high
check: script
from: LICENSE-DIFF
headline: LICENSE differs from the template's MIT licence
---
## What goes wrong

Companion ships every module under the MIT licence. Other terms mean it can't be bundled without talking to Bitfocus first.

## Good

The template's licence text, with the maintainer's own copyright line.

## Not a finding

The name and year in the copyright line, and where lines wrap.

## How to fix

Copy the licence text from the template and keep your own copyright line. If the module needs other terms, talk to Bitfocus.
