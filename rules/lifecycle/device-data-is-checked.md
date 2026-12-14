---
title: Odd data from the device doesn't break the module
severity: medium
check: ai
group: lifecycle
---
## What goes wrong

One incomplete or unexpected message from the device throws an error, and the updates after it are lost.

## Bad

```ts
socket.on('data', (d) => this.handle(JSON.parse(d.toString())))
// a message split over two packets throws
```

## Good

The module collects data until a message is complete, and skips what it can't read.

## Not a finding

Doubts about how this device behaves, when the code is clearly written for that behaviour. The maintainer knows the device.

## How to check

Report it only when the code shows that normal network behaviour, such as a split or joined TCP message, breaks it.

## How to fix

Buffer the data and handle errors while reading it.
