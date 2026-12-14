---
title: Button images are base64 text
severity: high
check: ai
group: api
applies: { api: ">=2.0" }
---
## What goes wrong

The button stays empty.

## Bad

```ts
return { imageBuffer: buffer }
```

## Good

```ts
return { imageBuffer: buffer.toString('base64') }
```

## How to fix

Convert the buffer to base64.
