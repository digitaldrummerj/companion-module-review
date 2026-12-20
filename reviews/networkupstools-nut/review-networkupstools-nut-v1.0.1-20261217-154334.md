# Review: companion-module-networkupstools-nut v1.0.1

| Field | Value |
| --- | --- |
| **Module** | `companion-module-networkupstools-nut` |
| **Version** | v1.0.1 |
| **Release** | New module — never published |
| **API** | 1 (base 1.13.6, yarn.lock) |
| **Template** | [`companion-module-template-js-v1` @ `9e222b4`](https://github.com/bitfocus/companion-module-template-js/tree/9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1) (2026-03-26, pinned) · `.yarnrc.yml` from [`companion-module-template-js` @ `b739c3e`](https://github.com/bitfocus/companion-module-template-js/tree/b739c3ee846a82c3fcd925e606bb6fff7fcc7615) (2026-12-16) |
| **Scope** | Whole module (first release) |
| **Commit** | [`caf0755`](https://github.com/bitfocus/companion-module-networkupstools-nut/tree/caf0755c166ce8dd916d70703d04588bbb7c6c24) |
| **Review date** | 2026-12-17 |

## Verdict: ❌ Changes Required

## 📋 Issues

### Blocking

- [ ] [C1: Source files sit outside src/](#c1-source-files-sit-outside-src)
- [ ] [C2: `package.json` is missing the template's Yarn version, `format` script and Prettier setup](#c2-packagejson-is-missing-the-templates-yarn-version-format-script-and-prettier-setup)
- [ ] [C3: The packages don't install from the lockfile](#c3-the-packages-dont-install-from-the-lockfile)
- [ ] [H1: Poll timers can keep running after the connection is disabled](#h1-poll-timers-can-keep-running-after-the-connection-is-disabled)
- [ ] [H2: The template's `upgrades.js` file is missing](#h2-the-templates-upgradesjs-file-is-missing)

### Non-blocking

- [ ] [M1: UPS commands stay missing when the UPS driver isn't ready at connect time](#m1-ups-commands-stay-missing-when-the-ups-driver-isnt-ready-at-connect-time)
- [ ] [M2: The connection stays on "Connecting" without a reason when the server refuses the UPS data](#m2-the-connection-stays-on-connecting-without-a-reason-when-the-server-refuses-the-ups-data)

## 🔴 Critical

### C1: Source files sit outside src/

- **Source:** 🤖 [template/source-in-src](../../rules/template/source-in-src.md) (scripted check)
- **File:** [`main.js`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/main.js)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-js/blob/9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1/package.json), [`companion/manifest.json`](https://github.com/bitfocus/companion-module-template-js/blob/9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1/companion/manifest.json) in `companion-module-template-js` at `9e222b4`

**What goes wrong:** People looking for the module's code look in `src/`, and the shared lint and build settings only cover that folder.

**Why it happens:** Source file at module root — all source must be under src/

**Fix:** Move the files to `src/`, then update `main` in `package.json` and `runtime.entrypoint` in `companion/manifest.json`.

### C2: `package.json` is missing the template's Yarn version, `format` script and Prettier setup

- **Source:** 🤖 [package/required-fields](../../rules/package/required-fields.md) (scripted check)
- **File:** [`package.json`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/package.json)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-js/blob/9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1/package.json) in `companion-module-template-js` at `9e222b4`

**What goes wrong:** Users notice nothing. Someone who builds or takes over the module isn't told which Yarn version to use, and can't run `yarn format` like in other Companion modules. The README also says to use `npm install`, but the repository ships a `yarn.lock` and ignores `package-lock.json`. Following the README can give different dependency versions than the released build.

**Why it happens:** The template's `package.json` has a `packageManager` entry, `"yarn": "^4"` under `engines`, a `format` script, the `prettier` dev dependency and a `prettier` config entry. This module has none of them. Its `package` script matches the template. `README.md` lines 10-11 say `npm install` and `npm run package`.

**Confirm by:** Compare package.json with the template's package.json: the template has `packageManager`, `"yarn": "^4"` under engines, the `format` script, the `prettier` dev dependency and the `prettier` config entry; the module has none. Then see `npm install` in README.md line 10, while yarn.lock is in the repository and .gitignore line 2 ignores package-lock.json.

**Fix:** Add the template's values to `package.json`, run `yarn install` to update the lockfile, and change the README commands to `yarn install` and `yarn package`.

```json
"scripts": {
	"format": "prettier -w .",
	"package": "companion-module-build",
	"check": "for f in main.js src/*.js; do node --check $f || exit 1; done"
},
"engines": {
	"node": "^22.20",
	"yarn": "^4"
},
"devDependencies": {
	"@companion-module/tools": "^2.9.1",
	"prettier": "^3.7.4"
},
"prettier": "@companion-module/tools/.prettierrc.json",
"packageManager": "yarn@4.12.0"
```

### C3: The packages don't install from the lockfile

- **Source:** 🤖 [build/install](../../rules/build/install.md) (scripted check)
- **File:** [`package.json`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/package.json)

**What goes wrong:** The release build can't install the module's packages, so the version can't be published.

**Why it happens:** `yarn install --immutable` fails

**Evidence:**

```text
Error: EPERM: operation not permitted, open '~/.yarnrc'
    at Object.openSync (node:fs:560:18)
    at readFileSync (node:fs:444:35)
    at ~/Development/companion-module-review/.review-data/builds/networkupstools-nut-v1.0.1-20261217-154334/home/.cache/node/corepack/v1/yarn/1.22.22/lib/cli.js:97915:58
    at Array.map (<anonymous>)
    at parseRcPaths (~/Development/companion-module-review/.review-data/builds/networkupstools-nut-v1.0.1-20261217-154334/home/.cache/node/corepack/v1/yarn/1.22.22/lib/cli.js:97913:78)
    at Object.findRc (~/Development/companion-module-review/.review-data/builds/networkupstools-nut-v1.0.1-20261217-154334/home/.cache/node/corepack/v1/yarn/1.22.22/lib/cli.js:97927:10)
    at getRcConfigForCwd (~/Development/companion-module-review/.review-data/builds/networkupstools-nut-v1.0.1-20261217-154334/home/.cache/node/corepack/v1/yarn/1.22.22/lib/cli.js:57500:74)
    at ~/Development/companion-module-review/.review-data/builds/networkupstools-nut-v1.0.1-20261217-154334/home/.cache/node/corepack/v1/yarn/1.22.22/lib/cli.js:89251:56
    at Generator.next (<anonymous>)
    at step (~/Development/companion-module-review/.review-data/builds/networkupstools-nut-v1.0.1-20261217-154334/home/.cache/node/corepack/v1/yarn/1.22.22/lib/cli.js:310:30)
```

**Fix:** After fixing C2, then run `yarn install` and commit the changed `yarn.lock`.

## 🟠 High

### H1: Poll timers can keep running after the connection is disabled

- **Source:** 🔎 [lifecycle/destroy-stops-everything](../../rules/lifecycle/destroy-stops-everything.md) — verified
- **Classification:** 🆕 NEW
- **File:** [`main.js:147`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/main.js#L147), [`main.js:98-102`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/main.js#L98-L102), [`main.js:153-157`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/main.js#L153-L157), [`main.js:166-177`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/main.js#L166-L177), [`src/nut.js:35-41`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/src/nut.js#L35-L41)

**What goes wrong:** Users notice nothing: the leftover timers find no connection and send nothing to the NUT server, and Companion ends the module's process shortly after. It happens in two cases. If someone disables or deletes the connection within half a second of a successful `Run UPS command`, a delayed refresh is still waiting. If they do it while the module is still reading the UPS's commands or first values, the repeating poll (every 2000 ms by default) is started after the cleanup has already run, and nothing stops it.

**Why it happens:** `runCommand()` starts a 500 ms timer without storing it, so `teardown()` can't clear it. Separately, `teardown()` closes the socket, which makes the pending requests in `onConnected()` fail. The errors from `listCommands()` and `poll()` are caught, so `onConnected()` carries on and calls `startPolling()`. That creates a new interval after `destroy()` has finished.

**Evidence:**

```js
// main.js:147
			setTimeout(() => this.poll(), 500)
```

```js
// main.js:98-102
			this.commands = await client.listCommands(this.upsName).catch(() => [])
			this.updateDefinitions()

			await this.poll()
			this.startPolling()
```

```js
// main.js:153-157
	startPolling() {
		this.stopPolling()
		const ms = Math.max(500, Number(this.config.pollInterval) || 2000)
		this.pollTimer = setInterval(() => this.poll(), ms)
	}
```

```js
// main.js:166-177
	teardown() {
		this.stopPolling()
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer)
			this.reconnectTimer = null
		}
		if (this.client) {
			const client = this.client
			this.client = null
			client.destroy()
		}
	}
```

**Confirm by:** In main.js, line 147 discards the setTimeout handle, so teardown() (lines 166-177) can't clear it. For the interval, follow a destroy() during listCommands() or the first poll(): src/nut.js line 39 rejects the pending request, main.js line 98 or lines 121-128 catch that, and line 102 calls startPolling() without checking that the client is still in use.

**Fix:** Store the refresh timer and clear it in `teardown()`, and only start polling when this client is still the current one.

```js
// runCommand()
clearTimeout(this.refreshTimer)
this.refreshTimer = setTimeout(() => this.poll(), 500)

// onConnected(), after the awaited calls
this.commands = await client.listCommands(this.upsName).catch(() => [])
if (this.client !== client) return
this.updateDefinitions()

await this.poll()
if (this.client !== client) return
this.startPolling()

// teardown()
clearTimeout(this.refreshTimer)
this.refreshTimer = null
```

In `runCommand()`, also check that the client is still the current one after the awaited command, before starting the timer.

### H2: The template's `upgrades.js` file is missing

- **Source:** 🔎 [template/module-layout](../../rules/template/module-layout.md) — verified
- **Classification:** 🆕 NEW
- **File:** [`main.js:182`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/main.js#L182)
- **Template:** [`src/upgrades.js`](https://github.com/bitfocus/companion-module-template-js/blob/9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1/src/upgrades.js) in `companion-module-template-js` at `9e222b4`

**What goes wrong:** Users notice nothing in this first version. Someone who maintains the module later won't find the usual file for upgrade scripts, the functions that convert saved buttons when an action or option changes. The rest of the layout matches the template: CommonJS, `runEntrypoint`, and separate files for actions, feedbacks and variables.

**Why it happens:** The template keeps its upgrade scripts in `src/upgrades.js`, even while the list is empty, and passes that list to `runEntrypoint`. This module passes an empty list written directly in `main.js`.

**Evidence:**

```js
// main.js:182
runEntrypoint(NutInstance, [])
```

**Confirm by:** Open main.js line 182, which reads `runEntrypoint(NutInstance, [])`, and check that no upgrades.js exists anywhere in the module. The template has src/upgrades.js, and its src/main.js loads it on line 2 and passes it to `runEntrypoint` on line 63.

**Fix:** Add `src/upgrades.js` with an empty list and pass it to `runEntrypoint`.

```js
// src/upgrades.js
module.exports = [
	/*
	 * Place your upgrade scripts here
	 * Remember that once it has been added it cannot be removed!
	 */
]

// main.js
const UpgradeScripts = require('./src/upgrades')
// ...
runEntrypoint(NutInstance, UpgradeScripts)
```

## 🟡 Medium

### M1: UPS commands stay missing when the UPS driver isn't ready at connect time

- **Source:** 🔎 [behaviour/errors-are-visible](../../rules/behaviour/errors-are-visible.md)
- **Classification:** 🆕 NEW
- **File:** [`main.js:98-102`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/main.js#L98-L102), [`main.js:113-132`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/main.js#L113-L132), [`src/actions.js:2-17`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/src/actions.js#L2-L17), [`src/presets.js:54-65`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/src/presets.js#L54-L65)

**What goes wrong:** This affects users whose NUT server is already running while the UPS driver isn't ready yet, for example just after the computer starts. The connection first shows a warning such as `NUT driver: DRIVER-NOT-CONNECTED`, then turns OK by itself and shows battery values. But the Command list of "Run UPS command" stays empty and the "Commands" presets never appear. Nothing in the log says why. It stays that way until the module reconnects or the settings are saved again. Users can still type a command by hand.

**Why it happens:** The module asks for the command list only once, right after connecting. If that request fails, `.catch(() => [])` turns the error into an empty list without a log line. The regular poll recovers when the driver comes back, but it never asks for the commands again.

**Fix:** Log the failure, and load the command list again after the first successful poll if it hasn't loaded yet.

```js
async loadCommands(client) {
	try {
		this.commands = await client.listCommands(this.upsName)
		this.commandsLoaded = true
		this.updateDefinitions()
	} catch (err) {
		this.log('warn', `Could not load the UPS commands: ${err.message}`)
	}
}

// in onConnected(), instead of the listCommands line:
this.commandsLoaded = false

// in poll(), after listVars() succeeded:
if (!this.commandsLoaded) await this.loadCommands(this.client)
```

### M2: The connection stays on "Connecting" without a reason when the server refuses the UPS data

- **Source:** 🔎 [behaviour/errors-are-visible](../../rules/behaviour/errors-are-visible.md)
- **Classification:** 🆕 NEW
- **File:** [`main.js:121-128`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/main.js#L121-L128), [`main.js:101-109`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/main.js#L101-L109), [`main.js:79-80`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/main.js#L79-L80), [`main.js:53`](https://github.com/bitfocus/companion-module-networkupstools-nut/blob/caf0755c166ce8dd916d70703d04588bbb7c6c24/main.js#L53)

**What goes wrong:** This affects users whose NUT server answers the request for UPS data with an error other than "unknown UPS", "data stale" or "driver not connected". One way to get there is a UPS name field that holds only a space, because the module then asks for a UPS without a name. The connection stays on "Connecting" and no values appear. If the error starts later, the status stays OK while the values stop updating. The only hint is a debug line in the log. A misspelled UPS name isn't affected and shows a clear message.

**Why it happens:** `poll()` catches every error itself and updates the status for only three of them. All other errors are written to the debug log. `onConnected()` has code to show a failure, but it never sees these errors because `poll()` doesn't pass them on. A name with only a space also passes the `if (this.config.ups)` check and becomes empty after `trim()`.

**Fix:** Show other server errors in the status too, and trim the UPS name before checking whether it is empty.

```js
// poll()
} else if (this.client) {
	this.log('warn', `Poll failed: ${err.message}`)
	this.updateStatus(InstanceStatus.UnknownWarning, `Could not read UPS data: ${err.message}`)
}

// onConnected()
const ups = (this.config.ups || '').trim()
if (ups) {
	this.upsName = ups
} else {
	// use the first UPS, as now
}
```
