# Review: companion-module-obsidiancontrol-onyx v2.1.1

| Field | Value |
| --- | --- |
| **Module** | `companion-module-obsidiancontrol-onyx` |
| **Version** | v2.1.1 |
| **Release** | Update — last published v2.0.1 |
| **API** | 1 (base 1.15.1, yarn.lock) |
| **Template** | [`companion-module-template-js-v1` @ `9e222b4`](https://github.com/bitfocus/companion-module-template-js/tree/9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1) (2026-03-26, pinned) · `.yarnrc.yml` from [`companion-module-template-js` @ `b739c3e`](https://github.com/bitfocus/companion-module-template-js/tree/b739c3ee846a82c3fcd925e606bb6fff7fcc7615) (2026-12-16) |
| **Scope** | Changes since v2.0.1 |
| **Commit** | [`59ac61e`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/tree/59ac61ec38ccfc46740bfa4c4b2386642e07c19b) |
| **Review date** | 2026-12-17 |

## Verdict: ❌ Changes Required

## ❓ Assumptions

Some findings depend on assumptions the reviewers couldn't check. They're listed in [❓ Assumptions to Confirm](#-assumptions-to-confirm) at the end of this review.

## 📋 Issues

### Blocking

- [ ] [C1: Source files sit outside src/](#c1-source-files-sit-outside-src)
- [ ] [C2: Every reconnect adds another poll for active cuelists, and the old ones never stop](#c2-every-reconnect-adds-another-poll-for-active-cuelists-and-the-old-ones-never-stop)
- [ ] [H1: "Go to Cue in Cuelist" jumps to the wrong cue for point cues such as 1.8](#h1-go-to-cue-in-cuelist-jumps-to-the-wrong-cue-for-point-cues-such-as-18)
- [ ] [H2: The ONYX Manager notes in two actions no longer follow the connection setting](#h2-the-onyx-manager-notes-in-two-actions-no-longer-follow-the-connection-setting)

### Non-blocking

- [ ] [M1: The Active Cuelist feedback accepts a variable as text but never lights up with it](#m1-the-active-cuelist-feedback-accepts-a-variable-as-text-but-never-lights-up-with-it)

## 🔴 Critical

### C1: Source files sit outside src/

- **Source:** 🤖 [template/source-in-src](../../rules/template/source-in-src.md) (scripted check)
- **File:** [`main.js`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/main.js)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-js/blob/9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1/package.json), [`companion/manifest.json`](https://github.com/bitfocus/companion-module-template-js/blob/9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1/companion/manifest.json) in `companion-module-template-js` at `9e222b4`

**What goes wrong:** People looking for the module's code look in `src/`, and the shared lint and build settings only cover that folder.

**Why it happens:** Source file at module root — all source must be under src/

**Fix:** Move the files to `src/`, then update `main` in `package.json` and `runtime.entrypoint` in `companion/manifest.json`.

### C2: Every reconnect adds another poll for active cuelists, and the old ones never stop

- **Source:** 🔎 [api-v1/required-methods](../../rules/api-v1/required-methods.md) — verified
- **Classification:** 🔙 REGRESSION
- **File:** [`src/core/client.js:71-82`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/src/core/client.js#L71-L82), [`src/core/client.js:89-100`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/src/core/client.js#L89-L100), [`main.js:35-38`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/main.js#L35-L38), [`main.js:49-52`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/main.js#L49-L52)

**What goes wrong:** This affects connections with "Using ONYX Manager" turned on. Each time the connection drops and comes back, for example after a network hiccup or a restart of ONYX Manager, one more poll runs next to the old ones. After five reconnects with the default Polling Interval of 5000 ms, the module sends `QLActive` six times every 5 seconds and writes six log lines for it. Saving the settings doesn't stop the extra polls; only disabling or restarting the connection does. Connections without ONYX Manager aren't affected.

**Why it happens:** `TelnetHelper` reconnects by itself and emits `connect` again each time, and the handler then starts a new `setInterval` and overwrites `self.pollTimer`. In v2.0.1 the handler cleared the old timer first, but this release moved that cleanup to a `close` handler. `TelnetHelper` never emits `close`, only `end` and `error`, so the cleanup never runs. `destroy()` and `configUpdated()` can only stop the newest timer.

**Evidence:**

```js
// src/core/client.js:71-82
	self.socket.on('connect', () => {
		self.log('debug', 'Connected to Onyx console')
		self.updateStatus(InstanceStatus.Ok)

		// Start polling for active cuelists, only if using ONYX Manager
		if (self.config.usingManager) {
			self.log('debug', `Polling interval: ${self.config.polling_interval}`)
			self.pollTimer = setInterval(() => {
				sendCommand('QLActive', self)
			}, self.config.polling_interval)
		}
	})
```

```js
// src/core/client.js:89-100
	self.socket.on('close', (hadError) => {
		if (hadError) {
			self.log('error', 'Socket closed due to an error.')
		} else {
			self.log('error', 'Socket closed.')
		}

		if (self.pollTimer) {
			clearInterval(self.pollTimer)
			self.pollTimer = undefined
		}
	})
```

```js
// main.js:35-38
		if (this.pollTimer) {
			clearInterval(this.pollTimer)
			this.pollTimer = undefined
		}
```

```js
// main.js:49-52
		if (this.pollTimer) {
			clearInterval(this.pollTimer)
			this.pollTimer = undefined
		}
```

**Confirm by:** In @companion-module/base 1.15.1, `dist/helpers/telnet.js` lines 51-59 forward only connect, end, error, status_change, iac, sb, data and drain, never `close`. `dist/helpers/tcp.js` lines 65-70 and 145-154 reconnect the same socket and emit `connect` again each time. To see it live, turn on "Using ONYX Manager", restart the Telnet server a few times, save the settings, and count the `Command sent: QLActive` log lines per interval.

**Fix:** Clear the old timer in the `connect` handler before starting a new one, as v2.0.1 did, and use `end` instead of `close` if polling should also stop on a disconnect.

```js
if (self.config.usingManager) {
	if (self.pollTimer) clearInterval(self.pollTimer)
	self.pollTimer = setInterval(() => {
		sendCommand('QLActive', self)
	}, self.config.polling_interval)
}
```

## 🟠 High

### H1: "Go to Cue in Cuelist" jumps to the wrong cue for point cues such as 1.8

- **Source:** 🔎 [behaviour/actions-do-what-they-say](../../rules/behaviour/actions-do-what-they-say.md) — verified
- **Classification:** 🔙 REGRESSION
- **File:** [`src/actions.js:50-52`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/src/actions.js#L50-L52), [`src/actions.js:32-33`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/src/actions.js#L32-L33), [`src/actions.js:42-48`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/src/actions.js#L42-L48)

**What goes wrong:** Anyone who uses the action "Go to Cue in Cuelist" with a point cue is affected. With Cuelist Number 5 and Cue Number 1.8, the button now sends `GTQ 5,1`, so the console is told to go to cue 1 instead of cue 1.8. There is no error. In v2.0.1 the same button sent `GTQ 5,1.8`. Buttons with whole cue numbers aren't affected.

**Why it happens:** The callback now runs the Cue Number through `parseInt()`, which drops everything after the decimal point. The action's own information text says that point cues such as 1.8 are only unsupported when connected through ONYX Manager, so they are meant to work on the normal connection.

**Evidence:**

```js
// src/actions.js:50-52
		callback: async (event) => {
			sendCommand(`GTQ ${parseInt(event.options.cuelist)},${parseInt(event.options.cue)}`, self)
		},
```

```js
// src/actions.js:32-33
				value:
					'Point cue recall (i.e. cue 1.8) not supported while connected using ONYX Manager. See the module help for more info.',
```

```js
// src/actions.js:42-48
			{
				id: 'cue',
				type: 'textinput',
				useVariables: true,
				label: 'Cue Number',
				default: 1,
			},
```

**Confirm by:** With "Using ONYX Manager" off, set Cuelist Number to 5 and Cue Number to 1.8 in "Go to Cue in Cuelist", then press the button. The connection's log shows "Command sent: GTQ 5,1" instead of "GTQ 5,1.8".

**Fix:** Keep the decimals of the cue number, and use `parseInt()` only for the cuelist number.

```js
callback: async (event) => {
	const cue = String(event.options.cue).trim()
	sendCommand(`GTQ ${parseInt(event.options.cuelist)},${cue}`, self)
},
```

### H2: The ONYX Manager notes in two actions no longer follow the connection setting

- **Source:** 🔎 [open/unlisted](../../rules/open/unlisted.md)
- **Classification:** 🔙 REGRESSION
- **File:** [`src/actions.js:26-34`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/src/actions.js#L26-L34), [`src/actions.js:115-122`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/src/actions.js#L115-L122), [`src/config.js:32-38`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/src/config.js#L32-L38), [`src/actions.js:50-52`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/src/actions.js#L50-L52), [`main.js:54-59`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/main.js#L54-L59)
- **Assumptions:** [A1](#-assumptions-to-confirm)

**What goes wrong:** Two notes in the action options were meant to depend on the connection setting "Using ONYX Manager": the warning "Module not set up to use ONYX Manager" in "Go Schedule (ONYX Manager)", shown when the setting is off, and the note about point cues such as 1.8 in "Go to Cue in Cuelist", shown when it is on. In this release, turning the setting on or off no longer changes whether they appear, so users can miss the warning when they add "Go Schedule (ONYX Manager)" to a connection that doesn't use ONYX Manager. The actions themselves still run.

**Why it happens:** `isVisibleExpression` decides whether an option shows, and `$(options:…)` in it only reads the options of the same action. `usingManager` is a connection setting, not an option of these actions, so the expressions never see its value. v2.0.1 put the setting's value into the expression and rebuilt the actions in `configUpdated()` when settings were saved. This release removed both.

**Evidence:**

```js
// src/actions.js:26-34
			{
				type: 'static-text',
				id: 'info',
				width: 12,
				isVisibleExpression: `$(options:usingManager) == true`,
				label: 'Information',
				value:
					'Point cue recall (i.e. cue 1.8) not supported while connected using ONYX Manager. See the module help for more info.',
			},
```

```js
// src/actions.js:115-122
			{
				type: 'static-text',
				id: 'info',
				width: 12,
				isVisibleExpression: `$(options:usingManager) == false`,
				label: 'Warning',
				value: 'Module not set up to use ONYX Manager. Please check module config.',
			},
```

```js
// src/config.js:32-38
	{
		type: 'checkbox',
		id: 'usingManager',
		label: 'Using ONYX Manager',
		default: false,
		disableAutoExpression: true,
	},
```

```js
// src/actions.js:50-52
		callback: async (event) => {
			sendCommand(`GTQ ${parseInt(event.options.cuelist)},${parseInt(event.options.cue)}`, self)
		},
```

**Confirm by:** Turn off "Using ONYX Manager", add the action "Go Schedule (ONYX Manager)" to a button and look for the warning.

**Fix:** Put the setting's value into `isVisibleExpression` as v2.0.1 did, and call `this.updateActions()` again in `configUpdated()` so the notes follow the setting after it is saved.

```js
// src/actions.js, "Go to Cue in Cuelist"
isVisibleExpression: `${self.config.usingManager === true}`,

// src/actions.js, "Go Schedule (ONYX Manager)"
isVisibleExpression: `${self.config.usingManager !== true}`,

// main.js, configUpdated()
this.config = config
this.updateActions()
```

## 🟡 Medium

### M1: The Active Cuelist feedback accepts a variable as text but never lights up with it

- **Source:** 🔎 [api-v1/parse-variables-in-feedbacks](../../rules/api-v1/parse-variables-in-feedbacks.md)
- **Classification:** 🆕 NEW
- **File:** [`src/feedbacks.js:12-25`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/src/feedbacks.js#L12-L25), [`src/actions.js:10-16`](https://github.com/bitfocus/companion-module-obsidiancontrol-onyx/blob/59ac61ec38ccfc46740bfa4c4b2386642e07c19b/src/actions.js#L10-L16)

**What goes wrong:** The "Cuelist" option of the "Active Cuelist" feedback is now a text field, like the "Cuelist Number" option of the actions. A user who enters a variable there, for example `$(internal:custom_my_cuelist)`, gets a button that never lights up, even when that cuelist is active. The same text works in the "Go Cuelist" action. Feedbacks with a plain number such as 18 aren't affected.

**Why it happens:** Companion only replaces variables in text options that have `useVariables`, and this option doesn't have it. The callback receives the raw text, and `parseInt()` turns it into `NaN`, which never matches a cuelist. The option also has `min` and `asInteger`, but text fields in base 1.15.1 support neither, so they do nothing.

**Fix:** Add `useVariables: true` to the option and remove `min` and `asInteger`.

```js
{
	id: 'cuelist',
	type: 'textinput',
	label: 'Cuelist',
	default: '1',
	useVariables: true,
},
```

## ❓ Assumptions to Confirm

| # | Assumption | Based on | Affects |
| --- | --- | --- | --- |
| A1 | Companion treats an unknown option in an expression as undefined, which isn't equal to `false`, so the "Go Schedule" warning stays hidden. If it did count as `false`, the warning would always show instead. | `input.d.ts` in the base package only says that `$(options:some_field_id)` reads the current options. The expression code is in Companion itself. | [H2](#h2-the-onyx-manager-notes-in-two-actions-no-longer-follow-the-connection-setting) |
