---
title: Native add-ons are part of the built package
severity: high
check: ai
group: api
---
## What goes wrong

The connection fails as soon as it starts, because the add-on is missing from the installed module. It works on the maintainer's machine, where the package is installed.

## Bad

```js
// build-config.cjs: doesn't copy the files of @serialport/bindings-cpp
module.exports = { useOriginalStructureDirname: true }
```

## Good

```js
// build-config.cjs
module.exports = { externals: { serialport: 'commonjs serialport' } }
```

## How to check

Only for modules that depend on a native add-on (`serialport`, `@julusian/midi`, `node-hid`, …). Look at `build-config.cjs`. The example was tested with `@companion-module/tools` 2.9.0.

## How to fix

List the package as an external in `build-config.cjs`, so the build installs it with its prebuilt files.
