---
title: The Regex pattern exists
severity: medium
check: ai
group: api
applies: { api: ">=2.2", language: js }
---
## What goes wrong

The field accepts anything, because the pattern is `undefined`.

## Bad

`Regex.IPADDRESS`, or `Regex.IPV4` with a base older than 2.2.2.

## Good

A pattern that the installed base package has.

## How to fix

Correct the name.
