---
title: Fields don't use old Regex patterns
severity: medium
check: script-then-ai
group: api
applies: { api: ">=2.2.2" }
from: REGEX-DEPRECATED
---
## What goes wrong

Companion logs a warning, and patterns such as `Regex.IP` refuse host names and IPv6 addresses.

## Bad

```ts
{ type: 'textinput', id: 'port', regex: Regex.PORT }
```

## Good

```ts
{ type: 'number', id: 'port', min: 1, max: 65535 }
```

No pattern for addresses, `checkbox` for yes/no, and `minLength: 1` instead of `SOMETHING`.

## Not a finding

`Regex.MAC_ADDRESS` and `Regex.TIMECODE`.

## How to check

Changing a settings field from text to a number needs an upgrade script. If this release makes that change, check that it has one.

## How to fix

Use the matching field type.
