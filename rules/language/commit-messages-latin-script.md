---
title: Commit messages are in English (German, Spanish, French, …)
severity: note
check: ai
group: definitions
---
## What goes wrong

Others can't follow why something changed.

## Bad

`Fehler beim Verbinden behoben`

## Good

`Fix connection error`

## How to check

Read `commits.txt`. Report at most one finding, name the language and quote one commit. Title: "**Commit messages:** the commit messages in this release are in German (for example `1a2b3c4` …). Please write future commit messages in English."
