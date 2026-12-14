---
title: Option ids are unique
severity: critical
check: ai
group: api
applies: { api: ">=2.0" }
covers: whole-module
---
## What goes wrong

A field is missing: Companion drops the second one with the same id.

## Good

Every id is used once within an action, a feedback or the settings.

## How to fix

Rename one of them. If it was released, add an upgrade script.
