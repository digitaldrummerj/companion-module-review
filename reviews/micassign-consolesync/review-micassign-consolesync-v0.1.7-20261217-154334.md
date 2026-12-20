# Review: companion-module-micassign-consolesync v0.1.7

| Field | Value |
| --- | --- |
| **Module** | `companion-module-micassign-consolesync` |
| **Version** | v0.1.7 |
| **Release** | New module — never published |
| **API** | 2.1 (base 2.1.3, yarn.lock) — requires Companion 5.0+ |
| **Template** | [`companion-module-template-ts` @ `a191be4`](https://github.com/bitfocus/companion-module-template-ts/tree/a191be4d8d25b18d402d573723a4894bf0e079b1) (2026-12-16) |
| **Scope** | Whole module (first release) |
| **Commit** | [`bd2e191`](https://github.com/bitfocus/companion-module-micassign-consolesync/tree/bd2e191045642a519bdeee0f1be4051843f0d955) |
| **Review date** | 2026-12-17 |

## Verdict: ❌ Changes Required

## 📋 Issues

### Blocking

- [ ] [C1: Required template files are missing](#c1-required-template-files-are-missing)
- [ ] [C2: .prettierignore differs from the template](#c2-prettierignore-differs-from-the-template)
- [ ] [C3: Eslint.config.mjs no longer uses the template's config](#c3-eslintconfigmjs-no-longer-uses-the-templates-config)
- [ ] [C4: Package.json is missing scripts from the template](#c4-packagejson-is-missing-scripts-from-the-template)
- [ ] [C5: Package.json is missing development packages from the template](#c5-packagejson-is-missing-development-packages-from-the-template)
- [ ] [C6: Package.json has no lint-staged section](#c6-packagejson-has-no-lint-staged-section)
- [ ] [C7: The module doesn't use its template's Node version everywhere](#c7-the-module-doesnt-use-its-templates-node-version-everywhere)
- [ ] [H1: `@companion-module/base` is pinned to an exact version instead of the template's `~` range](#h1-companion-modulebase-is-pinned-to-an-exact-version-instead-of-the-templates--range)

### Non-blocking

- [ ] [M1: Template files for GitHub are missing](#m1-template-files-for-github-are-missing)
- [ ] [NR1: Add feedbacks before 1.0.0, so buttons can show the device's state](#nr1-add-feedbacks-before-100-so-buttons-can-show-the-devices-state)
- [ ] [NR2: There are no ready-made buttons for channel names or refreshing](#nr2-there-are-no-ready-made-buttons-for-channel-names-or-refreshing)

## 🔴 Critical

### C1: Required template files are missing

- **Source:** 🤖 [template/required-files](../../rules/template/required-files.md) (scripted check)
- **File:** [`.gitattributes`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/.gitattributes), [`.husky/pre-commit`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/.husky/pre-commit)
- **Template:** [`.gitattributes`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/.gitattributes), [`.husky/pre-commit`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/.husky/pre-commit) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** People who build, test or maintain the module rely on these files being there. Without them the module behaves differently from every other Companion module, and problems are harder to trace.

**Why it happens:** The check found:

- `.gitattributes`: Required file is missing (tracked by the template)
- `.husky/pre-commit`: Required file is missing (tracked by the template)

**Fix:** Copy the missing files from the template for this API version, without changing them.

### C2: .prettierignore differs from the template

- **Source:** 🤖 [template/prettierignore](../../rules/template/prettierignore.md) (scripted check)
- **File:** [`.prettierignore`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/.prettierignore)
- **Template:** [`.prettierignore`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/.prettierignore) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** Files listed here are never formatted. Hand-written code that is listed drifts away from the shared style.

**Why it happens:** Extra lines that hide files in the repository: `/.github/workflows/companion-module-checks.yaml`

**Fix:** Put back the template's lines, and remove lines that hide hand-written code.

### C3: Eslint.config.mjs no longer uses the template's config

- **Source:** 🤖 [template/eslint-config](../../rules/template/eslint-config.md) (scripted check)
- **File:** [`eslint.config.mjs`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/eslint.config.mjs)
- **Template:** [`eslint.config.mjs`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/eslint.config.mjs) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** The shared lint rules don't run, so mistakes they normally catch can reach a release.

**Why it happens:** Differs from template (template import missing: import { generateEslintConfig } from '@companion-module/tools/eslint/config.mjs'; line 1: found 'import eslint from '@eslint/js'', template 'import { generateEslintConfig } from '@companion-module/tools/eslint/config.mjs'')

**Fix:** Start from the template's file and add the module's own blocks after it.

### C4: Package.json is missing scripts from the template

- **Source:** 🤖 [package/scripts](../../rules/package/scripts.md) (scripted check)
- **File:** [`package.json`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/package.json)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/package.json) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** The release build and the GitHub checks run these scripts by name and fail when one is missing.

**Why it happens:** The check found:

- `package.json`: Missing required script 'postinstall'
- `package.json`: Missing required script 'dev'

**Fix:** Copy the missing scripts from the template.

### C5: Package.json is missing development packages from the template

- **Source:** 🤖 [package/dev-dependencies](../../rules/package/dev-dependencies.md) (scripted check)
- **File:** [`package.json`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/package.json)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/package.json) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** Building, formatting or checking the module fails on a fresh copy.

**Why it happens:** The check found:

- `package.json`: Missing devDependency 'husky' (present in template)
- `package.json`: Missing devDependency 'lint-staged' (present in template)

**Fix:** Add the missing packages with `yarn add --dev`.

### C6: Package.json has no lint-staged section

- **Source:** 🤖 [package/lint-staged](../../rules/package/lint-staged.md) (scripted check)
- **File:** [`package.json`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/package.json)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/package.json) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** The commit hook has nothing to run, so unformatted code gets committed.

**Why it happens:** Missing 'lint-staged' section (present in template)

**Fix:** Copy the `lint-staged` section from the template.

### C7: The module doesn't use its template's Node version everywhere

- **Source:** 🤖 [template/node-version](../../rules/template/node-version.md) (scripted check)
- **File:** [`companion/manifest.json`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/companion/manifest.json)
- **Template:** [`companion/manifest.json`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/companion/manifest.json) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** The module runs, builds or is checked on a different Node version than the template for its API version. Something that works for the maintainer can then fail for users.

**Why it happens:** The API 2.1 template runs on Node 26; update every place still on another version: companion/manifest.json runtime.type 'node22' -> 'node26'; package.json engines.node '^22.20' -> '^26'; package.json devDependencies @types/node '^22.20.5' -> '^26.6.4'; .github/workflows/ci.yml line 28 node-version '22.x' -> 26.x; .github/workflows/release.yml line 70 node-version '22.x' -> 26.x

**Fix:** Update every place listed above to the template's value.

## 🟠 High

### H1: `@companion-module/base` is pinned to an exact version instead of the template's `~` range

- **Source:** 🔎 [template/package-json-values](../../rules/template/package-json-values.md) — verified
- **Classification:** 🆕 NEW
- **File:** [`package.json:29`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/package.json#L29)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/package.json) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** Users notice nothing. Maintainers do: a normal dependency update stays on `2.1.3` and doesn't pick up later 2.1.x fixes of the Companion base package, unlike modules that follow the template.

**Why it happens:** `package.json` lists `@companion-module/base` as `2.1.3`, which allows only that version. The TypeScript template for this API version uses `~2.1.3`, which also allows later 2.1.x versions.

**Evidence:**

```json
		"@companion-module/base": "2.1.3"
```

**Confirm by:** Open `package.json` line 29 and compare it with line 26 of the template's `package.json`: the module has `"@companion-module/base": "2.1.3"`, the template has `"~2.1.3"`.

**Fix:** Use the template's version style, then run `yarn install` so `yarn.lock` is updated too.

```json
"dependencies": {
	"@companion-module/base": "~2.1.3"
}
```

## 🟡 Medium

### M1: Template files for GitHub are missing

- **Source:** 🤖 [template/github-files-missing](../../rules/template/github-files-missing.md) (scripted check)
- **File:** [`.github/workflows/node.yaml`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/.github/workflows/node.yaml), [`.github/workflows/release.yaml`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/.github/workflows/release.yaml)
- **Template:** [`.github/workflows/node.yaml`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/.github/workflows/node.yaml), [`.github/workflows/release.yaml`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/.github/workflows/release.yaml) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** Without the template's workflows, GitHub doesn't check the module on every push, so a broken build shows up only after submission.

**Why it happens:** The check found:

- `.github/workflows/node.yaml`: Required file is missing (tracked by the template)
- `.github/workflows/release.yaml`: Required file is missing (tracked by the template)

**Fix:** Copy the missing files from the template.

## 🔮 Next Release

### NR1: Add feedbacks before 1.0.0, so buttons can show the device's state

- **Source:** 🔎 [first-release/feedbacks-before-1-0](../../rules/first-release/feedbacks-before-1-0.md)
- **Classification:** 🆕 NEW
- **File:** [`src/main.ts:8-14`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/src/main.ts#L8-L14), [`src/main.ts:36-42`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/src/main.ts#L36-L42)
- **Template:** [`src/feedbacks.ts`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/src/feedbacks.ts) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** The connection offers no feedbacks. A user can put a channel name on a button with a variable such as `channel_6_name`, but the module has no ready-made way to change the button's colour when that channel has a certain name. That's fine for 0.1.7, but should be there before 1.0.0.

**Why it happens:** A feedback is what lets a button change its look when something changes. The module defines actions and variables only: its feedback type is empty and `init()` never calls `setFeedbackDefinitions()`. It already reads every channel name, so the needed data is there.

**Fix:** Add `src/feedbacks.ts` as in the template, with for example a "Channel name matches" feedback that has a channel number and a text to compare. Keep the latest names in the module and call `checkFeedbacks()` with the feedback's id after a full refresh and after a single-channel refresh.

### NR2: There are no ready-made buttons for channel names or refreshing

- **Source:** 🔎 [first-release/presets](../../rules/first-release/presets.md)
- **Classification:** 🆕 NEW
- **File:** [`src/main.ts:36-42`](https://github.com/bitfocus/companion-module-micassign-consolesync/blob/bd2e191045642a519bdeee0f1be4051843f0d955/src/main.ts#L36-L42)
- **Template:** [`src/presets.ts`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/src/presets.ts) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** A user who opens the Presets page finds nothing for MicAssign. With the default of 24 channels, they have to build every button that shows a channel name themselves, and also the button for "Refresh all channel names".

**Why it happens:** Presets are ready-made buttons that users drag onto a page. The module never calls `setPresetDefinitions()`, and the template's `presets.ts` file isn't there.

**Fix:** Please add presets before the 1.0.0 release.  Add `src/presets.ts` with one button per configured channel that shows its name variable and runs "Refresh one channel name", plus one button for "Refresh all channel names". Rebuild the presets when "Channels to read" changes.
