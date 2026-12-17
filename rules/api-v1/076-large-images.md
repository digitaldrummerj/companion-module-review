---
title: Button images have a sensible size
severity: medium
check: ai
group: api
applies: { api: ">=1.10 <2" }
---
## What goes wrong

Buttons update slowly, and Companion uses a lot of memory.

## Bad

A feedback that returns a full-size picture as `imageBuffer`.

## Good

An image in the size of the button.

## How to fix

Scale the image down first.
