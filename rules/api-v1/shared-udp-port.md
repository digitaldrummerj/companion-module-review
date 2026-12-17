---
title: Two connections can share a UDP port
severity: medium
check: ai
group: api
applies: { api: ">=1.8 <2", protocols: [UDP, OSC] }
---
## What goes wrong

A user adds a second device and its connection fails, because the first one already uses the port.

## Bad

The module opens a fixed, well-known port itself.

## Good

It uses Companion's shared UDP listener.

## Not a finding

A port the user can change, or a device that only allows one connection.

## How to fix

Use `createSharedUdpSocket`.
