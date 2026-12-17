---
title: Passwords are stored as secrets
severity: nice
check: ai
group: api
applies: { api: ">=1.13" }
---
## What goes wrong

Passwords and tokens are readable in the settings and in exported files.

## Bad

```ts
{ type: 'textinput', id: 'password', label: 'Password' }
```

## Good

```ts
{ type: 'secret-text', id: 'password', label: 'Password' }
```

## How to check

Changing an existing field needs an upgrade script that moves the saved value.

## How to fix

Use `secret-text`.
