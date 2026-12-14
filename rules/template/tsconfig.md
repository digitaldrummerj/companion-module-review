---
title: TypeScript settings are close to the template
severity: note
check: script
from: TSCONFIG-DIFF
headline: "`{file}` differs from the template. Fine as long as the module builds; no change needed."
---
## What goes wrong

Nothing, as long as the module builds. It's only mentioned so the maintainer knows.

## Good

The same settings as the template, or changes the module needs.

## Not a finding

`tsconfig.json` widened so tests are type-checked: extra `include`, `exclude` or `types` entries, `rootDir`, `noEmit`.
