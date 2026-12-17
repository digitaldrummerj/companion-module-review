---
title: Variable ids only use allowed characters
severity: high
check: ai
group: api
applies: { api: ">=2.0" }
---
## What goes wrong

In Companion 5.1 and later, the variable never shows up and `$(module:id)` stays empty.

## Bad

```ts
`channel_${channel.name}_level` // "Main Mix/1" has a space and a slash
```

## Good

```ts
`channel_${channel.number}_level`
```

Letters, numbers, `-`, `_`, `.` and `!` are allowed. Names such as `constructor` aren't.

## How to check

Look for ids made from names that come from the device or the user.

## How to fix

Use a number instead of a name, or `sanitizeVariable(id)` from base 2.2.1.
