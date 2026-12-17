---
title: Variables are defined before they get a value
severity: medium
check: ai
group: definitions
---
## What goes wrong

A variable doesn't show up in Companion's list, or stays empty until the next update.

## Bad

`setVariableValues({ input_name: … })` with no `input_name` in the definitions.

## Good

Every variable that gets a value is defined first, also the ones made from device data.

## How to fix

Add the definition, or rebuild the definitions before setting the values.
