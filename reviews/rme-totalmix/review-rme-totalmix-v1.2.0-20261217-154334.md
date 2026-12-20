# Review: companion-module-rme-totalmix v1.2.0

| Field | Value |
| --- | --- |
| **Module** | `companion-module-rme-totalmix` |
| **Version** | v1.2.0 |
| **Release** | Update — last published v1.1.0 |
| **API** | 2.1 (base 2.1.3, yarn.lock) — requires Companion 5.0+ |
| **Template** | [`companion-module-template-ts` @ `a191be4`](https://github.com/bitfocus/companion-module-template-ts/tree/a191be4d8d25b18d402d573723a4894bf0e079b1) (2026-12-16) |
| **Scope** | Changes since v1.1.0 |
| **Commit** | [`aa2a105`](https://github.com/bitfocus/companion-module-rme-totalmix/tree/aa2a10583dc2970a07e8b970391116c768b67e5b) |
| **Review date** | 2026-12-17 |

## Verdict: ❌ Changes Required

## 📋 Issues

### Blocking

- [ ] [C1: .prettierignore differs from the template](#c1-prettierignore-differs-from-the-template)
- [ ] [C2: The module doesn't use its template's Node version everywhere](#c2-the-module-doesnt-use-its-templates-node-version-everywhere)
- [ ] [H1: A short display timer keeps running after the connection is disabled or its settings are saved](#h1-a-short-display-timer-keeps-running-after-the-connection-is-disabled-or-its-settings-are-saved)
- [ ] [H2: `package.json` pins `@companion-module/base` to exactly 2.1.3 instead of the template's `~2.1.3`](#h2-packagejson-pins-companion-modulebase-to-exactly-213-instead-of-the-templates-213)

### Non-blocking

- [ ] [M1: Template files for GitHub are missing](#m1-template-files-for-github-are-missing)
- [ ] [L1: Holding a button that moves two faders only keeps moving one of them](#l1-holding-a-button-that-moves-two-faders-only-keeps-moving-one-of-them)

## 🔴 Critical

### C1: .prettierignore differs from the template

- **Source:** 🤖 [template/prettierignore](../../rules/template/prettierignore.md) (scripted check)
- **File:** [`.prettierignore`](https://github.com/bitfocus/companion-module-rme-totalmix/blob/aa2a10583dc2970a07e8b970391116c768b67e5b/.prettierignore)
- **Template:** [`.prettierignore`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/.prettierignore) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** Files listed here are never formatted. Hand-written code that is listed drifts away from the shared style.

**Why it happens:** Missing lines from the template: `package.json`, `/LICENSE.md`. Extra lines that hide files in the repository: `yarn.lock`

**Fix:** Put back the template's lines, and remove lines that were added.

### C2: The module doesn't use its template's Node version everywhere

- **Source:** 🤖 [template/node-version](../../rules/template/node-version.md) (scripted check)
- **File:** [`companion/manifest.json`](https://github.com/bitfocus/companion-module-rme-totalmix/blob/aa2a10583dc2970a07e8b970391116c768b67e5b/companion/manifest.json)
- **Template:** [`companion/manifest.json`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/companion/manifest.json) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** The module runs, builds or is checked on a different Node version than the template for its API version. Something that works for the maintainer can then fail for users.

**Why it happens:** The API 2.1 template runs on Node 26; update every place still on another version: companion/manifest.json runtime.type 'node22' -> 'node26'; package.json engines.node '^22.20' -> '^26'; package.json devDependencies @types/node '^22.19.17' -> '^26.6.4'; tsconfig.build.json extends "@companion-module/tools/tsconfig/node22/recommended-esm.json" -> "@companion-module/tools/tsconfig/node26/recommended.json"; .github/workflows/node.yaml line 19 step name 'Use Node.js 22.x' -> 'Use Node.js 26.x'; .github/workflows/node.yaml line 22 node-version 22.x -> 26.x; .github/workflows/node.yaml line 45 step name 'Use Node.js 22.x' -> 'Use Node.js 26.x'; .github/workflows/node.yaml line 48 node-version 22.x -> 26.x

**Fix:** Update every place listed above to the template's value.

## 🟠 High

### H1: A short display timer keeps running after the connection is disabled or its settings are saved

- **Source:** 🔎 [lifecycle/destroy-stops-everything](../../rules/lifecycle/destroy-stops-everything.md) — verified
- **Classification:** 🆕 NEW
- **File:** [`src/actions.ts:190`](https://github.com/bitfocus/companion-module-rme-totalmix/blob/aa2a10583dc2970a07e8b970391116c768b67e5b/src/actions.ts#L190), [`src/main.ts:118-131`](https://github.com/bitfocus/companion-module-rme-totalmix/blob/aa2a10583dc2970a07e8b970391116c768b67e5b/src/main.ts#L118-L131), [`src/main.ts:365-388`](https://github.com/bitfocus/companion-module-rme-totalmix/blob/aa2a10583dc2970a07e8b970391116c768b67e5b/src/main.ts#L365-L388)

**What goes wrong:** Every step of the new button fader presets, and every dial turn on a Fader encoder preset, starts a timer of 710 ms. It later refreshes the button so that a muted channel goes back from the fader value to `MUTED`. If someone disables the connection or saves its settings within that time, the timer still runs out. Users notice nothing: each timer fires only once, refreshes button feedback, and sends nothing to TotalMix.

**Why it happens:** `adjustPresetFader()` calls `setTimeout()` and doesn't keep the timer it returns. `stopConnection()`, which both `destroy()` and `configUpdated()` use, therefore can't clear it. Each step also starts another timer next to the earlier ones, so a quick dial turn leaves several waiting. The new hold-to-repeat timers are cleaned up correctly.

**Evidence:**

```ts
// src/actions.ts:190
	setTimeout(() => self.checkFeedbacks('preset_state'), FADER_PEEK_MS + 10)
```

```ts
// src/main.ts:118-131
	async destroy(): Promise<void> {
		this.stopConnection()
		this.log('debug', 'RME TotalMix instance destroyed')
	}

	async configUpdated(config: ModuleConfig): Promise<void> {
		this.stopConnection()
		this.config = normalizeConfig(config)
		this.updateActions()
		this.updateFeedbacks()
		this.updatePresets()
		this.updateVariableDefinitions()
		this.startConnection()
	}
```

```ts
// src/main.ts:365-388
	private stopConnection(): void {
		for (const key of this.faderHolds.keys()) this.stopFaderHold(key)
		this.updateSnapshotBlink(false)
		if (this.monitorTimer) clearInterval(this.monitorTimer)
		this.monitorTimer = undefined
		if (this.targetSyncTimer) clearInterval(this.targetSyncTimer)
		this.targetSyncTimer = undefined
		if (this.definitionRefreshTimer) clearTimeout(this.definitionRefreshTimer)
		this.definitionRefreshTimer = undefined
		if (this.variableDefinitionRefreshTimer) clearImmediate(this.variableDefinitionRefreshTimer)
		this.variableDefinitionRefreshTimer = undefined
		this.presetDefinitionRefreshPending = false
		this.targetSynchronizer?.clear()
		this.targetSynchronizer = undefined
		this.globalFeedbackTargets.clear()
		this.channelParameterFeedbackTargets.clear()
		this.roomEqFeedbackTargets.clear()
		this.unsubscribeState?.()
		this.unsubscribeState = undefined
		this.transport?.close()
		this.transport = undefined
		this.connectionActive = false
		this.connectionState = 'disconnected'
	}
```

**Confirm by:** Open src/actions.ts line 190 and see that the result of `setTimeout()` is not stored. Then read `stopConnection()` in src/main.ts lines 365-388: it clears the fader hold, blink, monitor, sync and definition-refresh timers, but not this one.

**Fix:** Keep the timer on the module instance, restart it on each step, and clear it in `stopConnection()`.

```ts
// main.ts
private faderPeekTimer?: NodeJS.Timeout

scheduleFaderPeekRefresh(): void {
	clearTimeout(this.faderPeekTimer)
	this.faderPeekTimer = setTimeout(() => {
		this.faderPeekTimer = undefined
		this.checkFeedbacks('preset_state')
	}, FADER_PEEK_MS + 10)
}

// in stopConnection()
clearTimeout(this.faderPeekTimer)
this.faderPeekTimer = undefined

// actions.ts, in adjustPresetFader()
self.scheduleFaderPeekRefresh()
```

One shared timer delays the refresh for a first channel while a second one is being adjusted. Use one timer per target if that matters.

### H2: `package.json` pins `@companion-module/base` to exactly 2.1.3 instead of the template's `~2.1.3`

- **Source:** 🔎 [template/package-json-values](../../rules/template/package-json-values.md) — verified
- **Classification:** ⚠️ PRE-EXISTING
- **File:** [`package.json:32`](https://github.com/bitfocus/companion-module-rme-totalmix/blob/aa2a10583dc2970a07e8b970391116c768b67e5b/package.json#L32)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/package.json) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** Users notice nothing on their buttons. For maintainers, the module is installed differently from other Companion modules: a normal dependency update never picks up a bugfix release of the Companion base package, such as 2.1.4, until someone edits this line by hand.

**Why it happens:** The template writes the base package as `~2.1.3`, which allows newer bugfix releases within 2.1. This module writes `2.1.3` without the `~`, which allows only that one version.

**Evidence:**

```json
		"@companion-module/base": "2.1.3"
```

**Confirm by:** Compare line 32 of the module's `package.json` (`"@companion-module/base": "2.1.3"`) with line 26 of the template's `package.json` (`"@companion-module/base": "~2.1.3"`).

**Fix:** Write the version the way the template does, then run `yarn install` so that `yarn.lock` matches.

```json
"dependencies": {
	"@companion-module/base": "~2.1.3"
}
```

## 🟡 Medium

### M1: Template files for GitHub are missing

- **Source:** 🤖 [template/github-files-missing](../../rules/template/github-files-missing.md) (scripted check)
- **File:** `.github/workflows/release.yaml`
- **Template:** [`.github/workflows/release.yaml`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/.github/workflows/release.yaml) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** Without the template's workflows, GitHub doesn't check the module on every push, so a broken build shows up only after submission.

**Why it happens:** Required file is missing (tracked by the template)

**Fix:** Copy the missing files from the template.

## 🟢 Low

### L1: Holding a button that moves two faders only keeps moving one of them

- **Source:** 🔎 [open/unlisted](../../rules/open/unlisted.md)
- **Classification:** 🆕 NEW
- **File:** [`src/actions.ts:684-692`](https://github.com/bitfocus/companion-module-rme-totalmix/blob/aa2a10583dc2970a07e8b970391116c768b67e5b/src/actions.ts#L684-L692), [`src/main.ts:162-190`](https://github.com/bitfocus/companion-module-rme-totalmix/blob/aa2a10583dc2970a07e8b970391116c768b67e5b/src/main.ts#L162-L190)

**What goes wrong:** This affects users who put the new action "Button fader - press or release" on one button twice, for example with the targets `input:0:0` and `input:1:0`, to move two channels together. A short press moves both faders by 1 dB. When the button is held, only the fader whose action started last keeps moving and the other one stops after its first step, so the two levels drift apart. Nothing appears in the log. The supplied presets control one fader per button and aren't affected.

**Why it happens:** The module remembers a running hold by button and surface only (`controlId` and `surfaceId`), not by fader. The second "Press" action therefore finds the first action's hold under the same key. `startFaderHold()` calls `stopFaderHold(key)` first, which cancels the repeat of the first fader.

**Fix:** Keep a separate hold for each target, and let "Release" stop every hold that belongs to the button and surface.

```ts
const control = JSON.stringify([controlId, surfaceId])
if (options.operation === 'stop') {
	self.stopFaderHolds(control) // stops all targets of this button
	return
}
requiredPresetTarget(options)
await self.startFaderHold(control, options.target, async (signal) =>
	adjustPresetFader(self, { ...options, unit: 'db' }, signal),
)
```
