---
title: eslint.config.mjs builds on the template's config
severity: critical
check: script
from: { check: CONFIG-DIFF, files: eslint.config.mjs }
headline: eslint.config.mjs no longer uses the template's config
---
## What goes wrong

The shared lint rules don't run, so mistakes they normally catch can reach a release.

## Bad

The file doesn't call `generateEslintConfig`, or changes one of the options the template passes to it.

## Good

```js
const baseConfig = await generateEslintConfig({ enableTypescript: true })
export default [...baseConfig, { files: ['test/**'], rules: {} }]
```

## Not a finding

Building on the template's config: extra imports, plugins, options, `ignores` and config blocks.

## How to fix

Start from the template's file and add the module's own blocks after it.
