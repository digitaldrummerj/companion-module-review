---
title: Actions, feedbacks and variables do what their name says
severity: high
check: ai
group: behaviour
---
## What goes wrong

A user presses a button during a show and something else happens, or nothing at all.

## Bad

```ts
mute_off: { name: 'Mute off', callback: () => this.send('MUTE 1') }
```

## Good

```ts
mute_off: { name: 'Mute off', callback: () => this.send('MUTE 0') }
```

## Not a finding

A guess about the device's protocol. Report it only when the module's own code or documentation proves the mistake.

## How to check

Follow each changed action from its options to the command it sends. Look for swapped values, numbers that are one off, wrong option ids, and conditions that can never be true.

## How to fix

Say which value or condition to change.
