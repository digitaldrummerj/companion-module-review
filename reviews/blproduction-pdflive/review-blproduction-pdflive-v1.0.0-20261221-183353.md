# Review: companion-module-blproduction-pdflive v1.0.0

| Field | Value |
| --- | --- |
| **Module** | `companion-module-blproduction-pdflive` |
| **Version** | v1.0.0 |
| **Release** | New module — never published |
| **API** | 2.1 (base 2.1.3, yarn.lock) — requires Companion 5.0+ |
| **Template** | [`companion-module-template-ts` @ `2fafd29`](https://github.com/bitfocus/companion-module-template-ts/tree/2fafd2998a7ad4619a79e62ac990649c296ad4f3) (2026-12-20) |
| **Scope** | Whole module (first release) |
| **Commit** | [`2145158`](https://github.com/bitfocus/companion-module-blproduction-pdflive/tree/214515810d085ac5446e9217a1a76e91b586e1d2) |
| **Review date** | 2026-12-21 |

## Verdict: ❌ Changes Required

## ❓ Assumptions

Some findings depend on assumptions the reviewers couldn't check. They're listed in [❓ Assumptions to Confirm](#-assumptions-to-confirm) at the end of this review.

## 📋 Issues

### Blocking

- [ ] [C1: Required template files are missing](#c1-required-template-files-are-missing)
- [ ] [C2: .prettierignore differs from the template](#c2-prettierignore-differs-from-the-template)
- [ ] [C3: Package.json is missing scripts from the template](#c3-packagejson-is-missing-scripts-from-the-template)
- [ ] [C4: Package.json is missing development packages from the template](#c4-packagejson-is-missing-development-packages-from-the-template)
- [ ] [C5: Package.json has no lint-staged section](#c5-packagejson-has-no-lint-staged-section)
- [ ] [C6: The module doesn't use its template's Node version everywhere](#c6-the-module-doesnt-use-its-templates-node-version-everywhere)
- [ ] [H1: A new module lists legacy ids](#h1-a-new-module-lists-legacy-ids)
- [ ] [H2: The module has no upgrade scripts file, unlike the template](#h2-the-module-has-no-upgrade-scripts-file-unlike-the-template)
- [ ] [H3: package.json scripts differ from the template's](#h3-packagejson-scripts-differ-from-the-templates)

### Non-blocking

- [ ] [M1: An empty server address shows "Connection failure" and adds an error to the log every two seconds](#m1-an-empty-server-address-shows-connection-failure-and-adds-an-error-to-the-log-every-two-seconds)

## 🔴 Critical

### C1: Required template files are missing

- **Source:** 🤖 [template/required-files](../../rules/template/required-files.md) (scripted check)
- **File:** `.husky/pre-commit`
- **Template:** [`.husky/pre-commit`](https://github.com/bitfocus/companion-module-template-ts/blob/2fafd2998a7ad4619a79e62ac990649c296ad4f3/.husky/pre-commit) in `companion-module-template-ts` at `2fafd29`

**What goes wrong:** People who build, test or maintain the module rely on these files being there. Without them the module behaves differently from every other Companion module, and problems are harder to trace.

**Why it happens:** Required file is missing (tracked by the template)

**Fix:** Copy the missing files from the template for this API version, without changing them.

### C2: .prettierignore differs from the template

- **Source:** 🤖 [template/prettierignore](../../rules/template/prettierignore.md) (scripted check)
- **File:** [`.prettierignore`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/.prettierignore)
- **Template:** [`.prettierignore`](https://github.com/bitfocus/companion-module-template-ts/blob/2fafd2998a7ad4619a79e62ac990649c296ad4f3/.prettierignore) in `companion-module-template-ts` at `2fafd29`

**What goes wrong:** Files listed here are never formatted. Hand-written code that is listed drifts away from the shared style.

**Why it happens:** Missing lines from the template: `/LICENSE.md`. Extra lines that hide files in the repository: `/LICENSE`

**Fix:** Put back the template's lines, and remove lines that hide hand-written code.

### C3: Package.json is missing scripts from the template

- **Source:** 🤖 [package/scripts](../../rules/package/scripts.md) (scripted check)
- **File:** [`package.json`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/package.json)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-ts/blob/2fafd2998a7ad4619a79e62ac990649c296ad4f3/package.json) in `companion-module-template-ts` at `2fafd29`

**What goes wrong:** The release build and the GitHub checks run these scripts by name and fail when one is missing.

**Why it happens:** The check found:

- `package.json`: Missing required script 'postinstall'
- `package.json`: Missing required script 'build:main'

**Fix:** Copy the missing scripts from the template.

### C4: Package.json is missing development packages from the template

- **Source:** 🤖 [package/dev-dependencies](../../rules/package/dev-dependencies.md) (scripted check)
- **File:** [`package.json`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/package.json)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-ts/blob/2fafd2998a7ad4619a79e62ac990649c296ad4f3/package.json) in `companion-module-template-ts` at `2fafd29`

**What goes wrong:** Building, formatting or checking the module fails on a fresh copy.

**Why it happens:** The check found:

- `package.json`: Missing devDependency 'husky' (present in template)
- `package.json`: Missing devDependency 'lint-staged' (present in template)

**Fix:** Add the missing packages with `yarn add --dev`.

### C5: Package.json has no lint-staged section

- **Source:** 🤖 [package/lint-staged](../../rules/package/lint-staged.md) (scripted check)
- **File:** [`package.json`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/package.json)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-ts/blob/2fafd2998a7ad4619a79e62ac990649c296ad4f3/package.json) in `companion-module-template-ts` at `2fafd29`

**What goes wrong:** The commit hook has nothing to run, so unformatted code gets committed.

**Why it happens:** Missing 'lint-staged' section (present in template)

**Fix:** Copy the `lint-staged` section from the template.

### C6: The module doesn't use its template's Node version everywhere

- **Source:** 🤖 [template/node-version](../../rules/template/node-version.md) (scripted check)
- **File:** [`companion/manifest.json`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/companion/manifest.json)
- **Template:** [`companion/manifest.json`](https://github.com/bitfocus/companion-module-template-ts/blob/2fafd2998a7ad4619a79e62ac990649c296ad4f3/companion/manifest.json) in `companion-module-template-ts` at `2fafd29`

**What goes wrong:** The module runs, builds or is checked on a different Node version than the template for its API version. Something that works for the maintainer can then fail for users.

**Why it happens:** The API 2.1 template runs on Node 26; update every place still on another version: companion/manifest.json runtime.type 'node22' -> 'node26'; package.json engines.node '^22.20' -> '^26'; package.json devDependencies @types/node '^22.19.17' -> '^26.6.4'; tsconfig.build.json extends "@companion-module/tools/tsconfig/node22/recommended-esm.json" -> "@companion-module/tools/tsconfig/node26/recommended.json"; .github/workflows/node.yaml line 21 step name 'Use Node.js 22.x' -> 'Use Node.js 26.x'; .github/workflows/node.yaml line 25 node-version 22.x -> 26.x

**Fix:** Update every place listed above to the value the finding names: the template's, or Node 26's for an API 1.x module on Node 26.

## 🟠 High

### H1: A new module lists legacy ids

- **Source:** 🤖 [manifest/legacy-ids](../../rules/manifest/legacy-ids.md) (scripted check)
- **File:** [`companion/manifest.json`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/companion/manifest.json)
- **Template:** [`companion/manifest.json`](https://github.com/bitfocus/companion-module-template-ts/blob/2fafd2998a7ad4619a79e62ac990649c296ad4f3/companion/manifest.json) in `companion-module-template-ts` at `2fafd29`

**What goes wrong:** Companion moves connections of any module with that id over to this one. A module that was never published replaces nothing, so it would take over connections that aren't its own.

**Why it happens:** legacyIds lists 'pdflive' but the module has never been published; it must be [] as in the template

**Fix:** Empty the list.

### H2: The module has no upgrade scripts file, unlike the template

- **Source:** 🔎 [template/module-layout](../../rules/template/module-layout.md) — verified
- **Classification:** 🆕 NEW
- **File:** [`src/main.ts:1-22`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/src/main.ts#L1-L22), [`src/main.ts:358`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/src/main.ts#L358)
- **Template:** [`src/main.ts`](https://github.com/bitfocus/companion-module-template-ts/blob/2fafd2998a7ad4619a79e62ac990649c296ad4f3/src/main.ts) in `companion-module-template-ts` at `2fafd29`
- **Assumptions:** [A2](#-assumptions-to-confirm)

**What goes wrong:** Users notice nothing today. But the TypeScript template for API 2.1 keeps upgrade scripts in `src/upgrades.ts` and exports `UpgradeScripts` from `main.ts`, and this module has neither. A maintainer who later renames an action or option has no place to put the script that keeps saved buttons working. Anyone used to the template also has to look harder to work out how the module is put together.

**Why it happens:** `src/upgrades.ts` was never added, and `src/main.ts` doesn't import or export `UpgradeScripts`. The template's `main.ts` has `import { UpgradeScripts } from './upgrades.js'` and `export { UpgradeScripts }` next to the default class export.

**Evidence:**

```ts
// src/main.ts:1-22
import { openAsBlob } from 'node:fs'
import path from 'node:path'
import { InstanceBase, InstanceStatus, type SomeCompanionConfigField } from '@companion-module/base'
import { updateActions, type ActionsSchema } from './actions.js'
import { getConfigFields, type ModuleConfig, type ModuleSecrets } from './config.js'
import { updateFeedbacks, type FeedbacksSchema } from './feedbacks.js'
import {
	getApiUrl,
	getActionRequest,
	getRequestHeaders,
	getWebSocketUrl,
	canAdvancePage,
	describeErrorResponse,
	formatPagePosition,
	isFirstPage,
	isLastPage,
	isPositiveInteger,
	reduceWebSocketMessage,
	type SharedState,
} from './protocol.js'
import { updatePresets } from './presets.js'
import { updateVariableDefinitions } from './variables.js'
```

```ts
// src/main.ts:358
export default ModuleInstance
```

**Confirm by:** List src/ (actions, config, feedbacks, main, presets, protocol, variables — no upgrades.ts) and grep the module for "upgrade": there are no matches. Compare with the template's src/main.ts lines 4 and 17.

**Fix:** Add the template's `src/upgrades.ts` with an empty list, and export it from `main.ts` the way the template does.

```ts
// src/upgrades.ts
import type { CompanionStaticUpgradeScript } from '@companion-module/base'
import type { ModuleConfig } from './config.js'

export const UpgradeScripts: CompanionStaticUpgradeScript<ModuleConfig>[] = []

// src/main.ts
import { UpgradeScripts } from './upgrades.js'
export { UpgradeScripts }
```

### H3: package.json scripts differ from the template's

- **Source:** 🔎 [template/package-json-values](../../rules/template/package-json-values.md) — verified
- **Classification:** 🆕 NEW
- **File:** [`package.json:7-15`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/package.json#L7-L15), [`package.json:28-36`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/package.json#L28-L36)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-ts/blob/2fafd2998a7ad4619a79e62ac990649c296ad4f3/package.json) in `companion-module-template-ts` at `2fafd29`
- **Assumptions:** [A1](#-assumptions-to-confirm)

**What goes wrong:** Users notice nothing. Developers who know the template see different scripts, though. `build`, `package` and `lint` use other commands than the template's, the template's `postinstall: husky` hook is missing, and so are the `husky` and `lint-staged` tools and their settings. Code is therefore not checked and formatted before each commit the way it is in other modules.

**Why it happens:** The template has `"build": "rimraf dist && run build:main"` with a separate `build:main` script, `"package": "run build && companion-module-build"`, `"lint": "run lint:raw ."`, `"postinstall": "husky"`, the `husky` and `lint-staged` dev dependencies, and a `lint-staged` block. This module instead calls `tsc` directly in `build`, uses `yarn build`/`yarn lint:raw`, and leaves out the husky and lint-staged setup.

**Evidence:**

```json
	"scripts": {
		"format": "prettier -w .",
		"build": "rimraf dist && tsc -p tsconfig.build.json",
		"dev": "tsc -p tsconfig.build.json --watch",
		"test": "yarn build && node --test test/*.test.mjs",
		"package": "yarn build && companion-module-build",
		"lint:raw": "eslint",
		"lint": "yarn lint:raw ."
	},
```

```json
	"devDependencies": {
		"@companion-module/tools": "^3.1.1",
		"@types/node": "^22.19.17",
		"eslint": "^10.12.0",
		"prettier": "^3.9.9",
		"rimraf": "^6.1.3",
		"typescript": "~6.0.3",
		"typescript-eslint": "^8.71.0"
	},
```

**Confirm by:** Compare the scripts and devDependencies of the module's package.json with companion-module-template-ts/package.json: postinstall, build:main, husky, lint-staged and the lint-staged block are missing, and build/package/lint use other commands.

**Fix:** Use the template's script values, and add the `husky` and `lint-staged` dev dependencies with the template's `lint-staged` block.

```json
"postinstall": "husky",
"package": "run build && companion-module-build",
"build": "rimraf dist && run build:main",
"build:main": "tsc -p tsconfig.build.json",
"lint": "run lint:raw ."
```

## 🟡 Medium

### M1: An empty server address shows "Connection failure" and adds an error to the log every two seconds

- **Source:** 🔎 [behaviour/missing-settings-are-handled](../../rules/behaviour/missing-settings-are-handled.md)
- **Classification:** 🆕 NEW
- **File:** [`src/main.ts:229-237`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/src/main.ts#L229-L237), [`src/main.ts:291-296`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/src/main.ts#L291-L296), [`src/main.ts:299-305`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/src/main.ts#L299-L305), [`src/protocol.ts:98-102`](https://github.com/bitfocus/companion-module-blproduction-pdflive/blob/214515810d085ac5446e9217a1a76e91b586e1d2/src/protocol.ts#L98-L102)

**What goes wrong:** A user who clears the "Server host" field, or saves it with only spaces, sees the connection status "Connection failure" with the text "Enter a valid server host and port". They do not see the "Bad configuration" status that Companion uses for settings that need fixing. The module also keeps trying to connect to the empty address, so the log gets a new "Could not connect to PDF Live: Enter a valid server host and port" error every two seconds, plus "Could not refresh the PDF list" at the start, until someone fixes the setting. Users with a valid host are not affected.

**Why it happens:** `startConnection()` runs without checking the settings first. `getBaseUrl()` throws when the host is empty. `openSocket()` catches that error, sets `InstanceStatus.ConnectionFailure` and calls `scheduleReconnect()`, which tries again after 2 seconds with the same empty host. This repeats forever.

**Fix:** In `startConnection()`, check the host and port before connecting. If they are missing, set the `BadConfig` status and return without starting any requests or reconnect timers.

```ts
if (!this.config.host?.trim() || !Number.isInteger(this.config.port)) {
	this.updateStatus(InstanceStatus.BadConfig, 'Enter the PDF Live server host and port')
	return
}
```

## ❓ Assumptions to Confirm

| # | Assumption | Based on | Affects |
| --- | --- | --- | --- |
| A1 | The rule's 'template's scripts run the template's commands' also covers template scripts and dev tools (husky, lint-staged) that the module leaves out completely, not only scripts that exist with different commands. | Rule template/package-json-values only excludes extra scripts/dependencies, engines.node and base version ranges | [H3](#h3-packagejson-scripts-differ-from-the-templates) |
| A2 | The layout rule counts a missing upgrades file as a deviation even when the first release has no upgrade scripts to put in it. | The rule's 'Good' list names `upgrades` among the separate files, and the template ships an upgrades.ts file. | [H2](#h2-the-module-has-no-upgrade-scripts-file-unlike-the-template) |
