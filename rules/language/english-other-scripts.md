---
title: Everything is in English (other alphabets)
severity: high
check: script
from: NOT-ENGLISH
headline: Parts of the module aren't in English
---
## What goes wrong

People who use, review or take over the module can't read these parts.

## Bad

```ts
// 连接设备
```

## Good

Comments, labels, messages, `HELP.md`, `README.md` and every other file are in English.

## Not a finding

The maintainer's name, Greek letters such as Δ or Ω, and test data in test files.

## How to fix

Translate the listed lines to English.
