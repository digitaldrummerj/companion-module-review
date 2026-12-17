# Review rules

Each file here is one rule: what it looks for, what bad and good look like, and how to fix it. The review app reads these files, so changing a rule means editing its file.

The file name starts with the rule's number, for example `lifecycle/001-destroy-stops-everything.md`. A number is never used twice and never changes, also not when a rule is removed.

A rule's id is its path without the number and `.md`: `lifecycle/destroy-stops-everything`. Settings and reviews use the id.

## A rule file

```markdown
---
title: destroy() stops everything the module started
severity: high
check: ai
group: lifecycle
---
## What goes wrong
## Bad
## Good
## Not a finding
## How to check
## How to fix
```

| Setting | Meaning |
| --- | --- |
| `title` | What a good module does |
| `severity` | `critical` and `high` block the release. `medium`, `low`, `nice`, `next` and `note` don't. `varies`: the check decides each time |
| `check` | `script`: a script decides. `ai`: Claude reads the code. `script-then-ai`: a script finds suspicious lines and Claude checks them |
| `group` | Which AI pass checks the rule (see `groups.yml`). Needed for `ai` and `script-then-ai` |
| `from` | Which script results the rule reports, optionally only for some files: `{ check: CONFIG-DIFF, files: ".github/**" }` |
| `headline` | Title of a finding made by a script. `{file}` and `{count}` are filled in |
| `combine` | `true`: one finding for all files instead of one each |
| `applies` | When the rule counts: `api` (`">=2.1"`, `"1.x"`), `language` (`ts`, `js`), `release` (`new`, `update`, `first-stable`), `version` (`"<1.0.0"`), `protocols` (`[TCP, UDP]`) |
| `covers` | `changed`: only what this release changed, when the review looks at changes. `whole-module`: always everything |
| `off-by-default` | `true`: only runs when a settings file turns it on |

All sections except "What goes wrong" and "Good" are optional. "Not a finding" is the one that saves the most time: it keeps false alarms from coming back.

## Turning rules off or changing them

- For every module: `settings.yml`
- For one module: `modules/<module>.yml`. It wins over `settings.yml`.

```yaml
rules:
  lifecycle/status-shows-failure:
    severity: off
    reason: The device never reports a failure
  template/prettierignore:
    allow: [/LICENSE]
dismissed:
  - rule: open/unlisted
    about: Numbering of duplicate port names
    reason: The maintainer declined it
```

`dismissed` is for one specific finding that shouldn't come back. The rule itself stays on.

The app's Rules page and the Drop menu of a finding write these files for you.

## Other files

- `groups.yml`: the AI passes.
- `_shared/`: instructions every AI pass gets: what never to report, confirmed facts about Companion, and how to write findings.

## Adding a rule

1. Create the file. Copy a similar one, and give it the next number after the highest one in all folders.
2. Run `npm test` in `app/`. It reports mistakes in rule files, also a number that is taken.
3. If a script should check it, the script result must be named in `from`.
