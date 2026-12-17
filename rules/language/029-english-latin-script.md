---
title: Everything is in English (German, Spanish, French, …)
severity: high
check: ai
group: definitions
covers: whole-module
---
## What goes wrong

People who use, review or take over the module can't read these parts.

## Bad

```ts
{ id: 'ein', label: 'Einschalten' } // schaltet das Gerät ein
```

## Good

```ts
{ id: 'on', label: 'Turn on' } // turns the device on
```

## Not a finding

Product and company names, the device's own menu names, language codes, text sent to the device, and test data in test files. Chinese, Japanese, Cyrillic and other alphabets are covered by a script.

## How to check

Look through comments, labels, choices, tooltips, status and log messages, `companion/HELP.md`, `README.md` and the manifest. Report one finding that lists every file with its lines. A deliberate choice ("the labels match the device's language") is still a finding.

## How to fix

Translate them to English.
