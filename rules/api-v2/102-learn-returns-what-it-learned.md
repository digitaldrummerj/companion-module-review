---
title: Learn only returns what it learned
severity: high
check: ai
group: api
applies: { api: ">=2.0" }
---
## What goes wrong

Pressing "Learn" replaces expressions the user typed into other options.

## Bad

```ts
learn: (action) => ({ ...action.options, level: this.level })
```

## Good

```ts
learn: () => ({ level: this.level })
```

## How to fix

Return only the learned options.
