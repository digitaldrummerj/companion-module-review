---
title: The module's own tests pass
severity: high
check: script
from: TEST-FAIL
headline: The module's tests fail
---
## What goes wrong

The module no longer does what its own tests say it should.

## Good

`yarn test` finishes without failures on the submitted version.

## Not a finding

Missing tests, few tests, or tests that could be better. Passing tests aren't mentioned either.

## How to fix

Correct the code, or the test if the change was intended.
