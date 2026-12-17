---
title: Feedbacks use Companion's invert option
severity: medium
check: ai
group: api
applies: { api: ">=1.5 <2" }
---
## What goes wrong

Users see two invert options that can cancel each other out.

## Bad

A yes/no feedback with its own "Invert" checkbox.

## Good

Companion adds the option by itself.

## How to fix

Remove the option and move its saved value with an upgrade script.
