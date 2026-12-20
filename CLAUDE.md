# companion-module-review — guide for Claude Code

This repo is the **workspace** for reviewing Bitfocus Companion modules for release approval: it produces a **ranked review report** for the maintainer. The review system itself — the orchestrator and review skills, the three review subagents, `/review-module`, and the PowerShell pipeline scripts — ships as the **`companion-module-review`** plugin in the [`bitfocus-companion-skills`](https://github.com/digitaldrummerj/bitfocus-companion-skills) marketplace, together with the companion knowledge plugins the reviewers consult. `.claude/settings.json` declares the marketplace and every plugin this workspace needs; `pwsh setup.ps1` (or `zsh setup.zsh`) installs any that are missing.

## Run a review

Say **"review the next module"** or **"review companion-module-X"**, or use **`/review-module [name] [tag|module|both]`**. Both invoke the plugin's `review-companion-module` skill, which runs the pipeline in order:

delivery-mode question → `bitfocus-queue.ps1` (marks never-published modules `new module`) → `bitfocus-setup-module.ps1` → assign you as reviewer in the portal → `module-facts.ps1` (runs `api-scan.ps1`; reports the API level — 1 / 2.0 / 2.1 / 2.2 — and which v2 reference files apply) → `validate-template.ps1 -RunBuild` → dispatch the `companion-protocol-reviewer`, `companion-qa-reviewer`, and `companion-compliance-reviewer` subagents → assemble one review under `reviews/{module}/` + a ⬜ `TRACKER.md` row → deliver it (auto mode) or wait for "submit".

The scripts live in the plugin (`<plugin>/scripts/`); the skill invokes them from there. Run from this repo's root — the scripts locate the workspace from `COMPANION_REVIEW_ROOT` or the git toplevel of the current directory.

**Scope** (default `tag`): `tag` = only this release's changes (`previousTag..reviewTag` diff); `module` = the whole current module, flat by severity; `both` = whole module classified new vs pre-existing.

## The review desk (`app/`) and the rules (`rules/`)

`app/` is a local web page that runs the same kind of review without any plugin: scripted checks, four Claude passes over the rules in `rules/`, a second check of every blocking finding, editing in place, a conversation with Claude about each review, and submitting. Start it with `npm start` in `app/`. See [app/README.md](app/README.md).

- A rule is one markdown file in `rules/` with a bad and a good example ([rules/README.md](rules/README.md)). Changes for every module go in `rules/settings.yml`, for one module in `rules/modules/<module>.yml`. Run `npm test` in `app/` after changing a rule.
- The plugin doesn't read `rules/` yet. When a review preference changes, update the rule too.
- `app/scripts/pwsh/` is a copy of the plugin's scripts. Change them in the plugin first, then run `npm run sync-scripts -- <plugin path>`.
- A review the app manages has its data in `.review-data/`. Don't edit its file in `reviews/` by hand or with `edit-finding.ps1`; use the page.
- Try things out with `COMPANION_REVIEW_ROOT` pointing at a copy of the repo, never against the real `reviews/`.

## Report-only — the hard rule

Reviews **report only**. NEVER:
- modify a module's code, run an auto-fix, or "apply" review findings;
- create `fix/...` branches inside a module's repo; or
- commit or push anything to a module's repo.

The **only** output of a review is the markdown file under `reviews/`. The maintainer applies the fixes themselves; a resubmission gets a re-review that *verifies* their changes.

## The developer portal

The review touches the Bitfocus developer portal only through the plugin's skills, in your logged-in Chrome. The review desk does the same in your browser (`app/src/engine/assign.ts`): it assigns you when a review starts, and when you click Submit it requests changes or approves, like `review-submit`. It doesn't review a module it couldn't assign to you:

- **`review-assign-reviewer`** assigns you as reviewer when a review starts. A batch assigns every module up front. It never takes over a module someone else holds.
- **`review-submit`** delivers the review:
  1. It commits and pushes the review, with its TRACKER row set to ✅.
  2. It clicks **Request changes** with the standard findings message and link, or **Approve**. The approval gets a link comment when there are non-blocking findings.
  3. After an approval it watches the build with `bitfocus-watch-build.ps1`, and flags a failed or stuck build for you.

## Workspace layout

- `reviews/` — completed reviews + `TRACKER.md` (the ✅/⬜ feedback-submitted ledger; ⬜ + a local review = "don't re-review yet").
- `companion-modules-reviewing/` — cloned modules under review (gitignored; each is its own git repo). **Never commit these.** Override with `COMPANION_MODULES_DIR`.
- `companion-module-templates/` — official JS/TS templates the validator diffs against, chosen by the module's base API level: `companion-module-template-{js,ts}` (`main`, API 2.1+), `…-v2.0.4` (API 2.0, pinned at the 2026-08-28 commits) and `…-v1` (API 1.x, pinned) (gitignored; cloned by `setup.ps1` / `setup.zsh`). Override with `COMPANION_TEMPLATES_DIR`. **Never auto-updated:** concurrent review sessions share these clones, so an automatic pull would move the reference mid-review. Refresh explicitly with the plugin's `update-templates.ps1` *between* sessions — it is the only thing that ever moves a template.
- `.claude/settings.json` — the marketplace, the enabled plugins, and the script permissions.
- `app/` — the review desk (local web page). `rules/` — the documented rules it runs. `.review-data/` — its local data (gitignored).
- `setup.ps1` / `setup.zsh` — workspace bootstrap (PowerShell / zsh): git hooks, plugin install, module/template directories.

## Changing the review system

Edit it in the skills repo, not here: `bitfocus-companion-skills/plugins/companion-module-review/` (skills, agents, command, scripts) and the shared companion plugins next to it. To try changes before they're published, run `claude --plugin-dir ~/Development/bitfocus-companion-skills/plugins/companion-module-review` from this repo, and set `COMPANION_REVIEW_PLUGIN_DIR` to the same path for `setup.ps1` / `setup.zsh`. The script tests live there too: `pwsh plugins/companion-module-review/scripts/tests/run-all.ps1` (no network needed).

## Conventions

- Run scripts with `pwsh`. They honor `COMPANION_REVIEW_ROOT` / `COMPANION_MODULES_DIR` / `COMPANION_TEMPLATES_DIR`.
- A review **aborts** if the template clone is behind upstream — a stale reference produces false findings against a correct module. Refresh with `update-templates.ps1`, then re-run.
- Reviews run one module at a time.
- Every review must pass markdownlint with `.markdownlint.jsonc` (the plugin's Step 7a runs `scripts/lint-review.ps1`, which uses a pinned markdownlint-cli2 and refuses any file outside `reviews/`; it's covered by the existing `pwsh …/companion-module-review/scripts/*` permission, so there's no separate `npx` allow rule). Line length is off; everything else is the default rule set.
- **Delivery mode is asked once per review cycle** (one review or a batch):
  - **Hold for my review** (the default): write the review and stop. The user reads it, then says "submit", which runs `review-submit`.
  - **Deliver automatically**: run `review-submit` as soon as the review is lint-clean.

  Never commit, push or act in the portal outside these two paths. Batches deliver one module at a time, in queue order, from the main session.
