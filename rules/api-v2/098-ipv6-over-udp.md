---
title: UDP works with IPv6 addresses
severity: medium
check: ai
group: api
applies: { api: ">=2.2.2", protocols: [UDP, OSC] }
---
## What goes wrong

A user enters an IPv6 address and nothing reaches the device.

## Bad

The settings accept any address, and the module always sends through a `udp4` socket.

## Good

`UDPHelper`, which picks the right kind, or a field that only accepts IPv4.

## How to fix

Use `UDPHelper`, or limit the field.
