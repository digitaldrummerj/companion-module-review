---
title: Devices on the network can be picked from a list
severity: nice
check: ai
group: api
applies: { api: ">=1.7 <2" }
off-by-default: true
---
## What goes wrong

Users have to find and type the device's address.

## Good

A `bonjour-device` field, when the device announces itself on the network.

## How to check

Only when the code or the help page shows that the device supports mDNS.

## How to fix

Add a `bonjour-device` field and the query in the manifest.
