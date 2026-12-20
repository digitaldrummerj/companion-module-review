# Review: companion-module-waves-lv1 v2.1.3 (follow-up to the v1.2.0 review)

| Field | Value |
| --- | --- |
| **Module** | `companion-module-waves-lv1` |
| **Version** | v2.1.3 |
| **Release** | Update — last published v1.1.0 |
| **API** | 2.1 (base 2.1.3, yarn.lock) — requires Companion 5.0+ |
| **Template** | [`companion-module-template-ts` @ `a191be4`](https://github.com/bitfocus/companion-module-template-ts/tree/a191be4d8d25b18d402d573723a4894bf0e079b1) (2026-12-16) |
| **Scope** | Changes since v1.1.0 |
| **Commit** | [`6c5331e`](https://github.com/bitfocus/companion-module-waves-lv1/tree/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52) |
| **Follow-up to** | [v1.2.0 review](review-waves-lv1-v1.2.0-20261030-090507.md) (2026-10-30, ❌ Changes Required) |
| **Review date** | 2026-12-17 |

## Verdict: ❌ Changes Required

## ❓ Assumptions

Some findings depend on assumptions the reviewers couldn't check. They're listed in [❓ Assumptions to Confirm](#-assumptions-to-confirm) at the end of this review.

## 📋 Issues

### Blocking

- [ ] [C1: The module doesn't use its template's Node version everywhere](#c1-the-module-doesnt-use-its-templates-node-version-everywhere)
- [ ] [H1: Switching from MyRemote to Companion Surface can leave a working connection on "Disconnected"](#h1-switching-from-myremote-to-companion-surface-can-leave-a-working-connection-on-disconnected)
- [ ] [H2: After a reconnect, send, Talk Back and plugin bypass buttons can show the old state and toggle the wrong way](#h2-after-a-reconnect-send-talk-back-and-plugin-bypass-buttons-can-show-the-old-state-and-toggle-the-wrong-way)

### Non-blocking

- [ ] [M1: Template files for GitHub are missing](#m1-template-files-for-github-are-missing)
- [ ] [M2: The "Internally routed to destination" feedback doesn't follow aux sends](#m2-the-internally-routed-to-destination-feedback-doesnt-follow-aux-sends)
- [ ] [N1: The Companion Surface password is readable in the connection settings and in exports](#n1-the-companion-surface-password-is-readable-in-the-connection-settings-and-in-exports)

### Notes

- [📝 Additional Notes](#-additional-notes)

## 🔴 Critical

### C1: The module doesn't use its template's Node version everywhere

- **Source:** 🤖 [template/node-version](../../rules/template/node-version.md) (scripted check)
- **File:** [`companion/manifest.json`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/companion/manifest.json)
- **Template:** [`companion/manifest.json`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/companion/manifest.json) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** The module runs, builds or is checked on a different Node version than the template for its API version. Something that works for the maintainer can then fail for users.

**Why it happens:** The API 2.1 template runs on Node 26; update every place still on another version: companion/manifest.json runtime.type 'node22' -> 'node26'; package.json engines.node '^22.20' -> '^26'; package.json devDependencies @types/node '^22.0.0' -> '^26.6.4'; tsconfig.build.json extends "@companion-module/tools/tsconfig/node22/recommended.json" -> "@companion-module/tools/tsconfig/node26/recommended.json"; .github/workflows/node.yaml line 19 step name 'Use Node.js 22.x' -> 'Use Node.js 26.x'; .github/workflows/node.yaml line 23 node-version 22.x -> 26.x; .github/workflows/node.yaml line 60 step name 'Use Node.js 22.x' -> 'Use Node.js 26.x' (commented out); .github/workflows/node.yaml line 63 node-version 22.x -> 26.x (commented out)

**Fix:** Update every place listed above to the template's value.

## 🟠 High

### H1: Switching from MyRemote to Companion Surface can leave a working connection on "Disconnected"

- **Source:** 🔎 [lifecycle/settings-change-replaces-the-old-connection](../../rules/lifecycle/settings-change-replaces-the-old-connection.md) — verified
- **Classification:** 🆕 NEW
- **File:** [`src/osc-tcp.ts:106-108`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/osc-tcp.ts#L106-L108), [`src/osc-tcp.ts:114-118`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/osc-tcp.ts#L114-L118), [`src/osc-tcp.ts:69-73`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/osc-tcp.ts#L69-L73), [`src/main.ts:327-333`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/main.ts#L327-L333), [`src/main.ts:1651-1653`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/main.ts#L1651-L1653), [`src/main.ts:1562-1567`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/main.ts#L1562-L1567), [`src/main.ts:1485-1491`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/main.ts#L1485-L1491)

**What goes wrong:** This affects users whose MyRemote connection is down and retrying when they change the settings, for example when they set "Connect through" to "Companion Surface" because MyRemote doesn't work. Companion Surface connects and the status turns green. Up to 3 seconds later the old MyRemote connection tries once more, fails, and sets the status to "Disconnected". It stays there although the buttons work, until the Companion Surface connection itself changes. If the LV1 does accept that late attempt, the old MyRemote connection stays open next to the new one. The same leftover attempt happens for the new "Read I/O patch" connection, and after the connection is disabled. Users whose MyRemote connection is up when they save aren't affected.

**Why it happens:** After a lost connection, `OscTcpClient` starts a 3 second timer to reconnect, but doesn't remember it. `disconnect()` therefore can't cancel it, and `connect()` sets `destroyed` back to `false`, so the timer opens a new socket on a client that was already stopped. The main client's `close` listener is still attached and calls `updateStatus(Disconnected)` without checking the mode or whether this client is still in use. The timer is older code, but this release adds the Companion Surface mode whose status it overwrites, and a second client (`ioOsc`) with the same leftover timer.

**Evidence:**

```ts
// src/osc-tcp.ts:106-108
			if (this.autoReconnect && !this.destroyed) {
				setTimeout(() => this.connect(), this.reconnectMs)
			}
```

```ts
// src/osc-tcp.ts:114-118
	disconnect(): void {
		this.destroyed = true
		this.autoReconnect = false
		if (this.socket) this.socket.destroy()
	}
```

```ts
// src/osc-tcp.ts:69-73
	connect(): void {
		if (this.socket) return
		this.destroyed = false
		const sock = new net.Socket()
		this.socket = sock
```

```ts
// src/main.ts:327-333
		if (restart) {
			if (this.osc) {
				this.osc.disconnect()
				this.osc = null
			}
			this.stopIoPatchClient()
			this.stopSurfaceClient()
```

**Confirm by:** In src/osc-tcp.ts, check that the `setTimeout(() => this.connect(), this.reconnectMs)` in the `close` handler is never stored or cleared, and that `connect()` resets `destroyed` to false. To see it live: set a wrong MyRemote port, wait for the retries, switch to a working Companion Surface and watch the status for a few seconds.

**Fix:** Remember the reconnect timer and cancel it in `disconnect()`, as `SurfaceClient` already does. This covers both `configUpdated()` and `destroy()`.

```ts
private reconnectTimer: NodeJS.Timeout | null = null

// in the 'close' handler
if (this.autoReconnect && !this.destroyed) {
	this.reconnectTimer = setTimeout(() => {
		this.reconnectTimer = null
		this.connect()
	}, this.reconnectMs)
}

disconnect(): void {
	this.destroyed = true
	this.autoReconnect = false
	if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
	this.reconnectTimer = null
	if (this.socket) this.socket.destroy()
}
```

### H2: After a reconnect, send, Talk Back and plugin bypass buttons can show the old state and toggle the wrong way

- **Source:** 🔎 [behaviour/actions-do-what-they-say](../../rules/behaviour/actions-do-what-they-say.md) — verified
- **Classification:** 🆕 NEW
- **File:** [`src/main.ts:532-571`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/main.ts#L532-L571), [`src/main.ts:1496-1508`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/main.ts#L1496-L1508), [`src/main.ts:787-824`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/main.ts#L787-L824), [`src/main.ts:334`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/main.ts#L334), [`src/surface-ui.ts:84-93`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/surface-ui.ts#L84-L93), [`src/surface-parity.ts:224`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/surface-parity.ts#L224), [`src/surface-parity.ts:289`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/surface-parity.ts#L289), [`src/surface-actions.ts:261`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/surface-actions.ts#L261), [`src/surface-actions.ts:272`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/surface-actions.ts#L272)
- **Assumptions:** [A1](#-assumptions-to-confirm)

**What goes wrong:** This affects Companion Surface mode. A send is on and its button is lit. eMotion is restarted with another session in which that send is off. The connection comes back as OK, but the button stays lit. Pressing "Send: On / Off" with "Toggle" then switches the send off, which it already is, so nothing happens until the second press. The same goes for "Talk Back: Engage to output", "Plugin: Slot bypass" and "Plugin: Rack In / Out". Strip mutes, solos and mute groups are read again and are correct.

**Why it happens:** On a new connection the module clears most of its state and the list of values it has already asked for, so that feedbacks ask the desk again. It doesn't clear `surfaceControls`, where the on / off values are kept. `surfaceValue()` finds the old value there and never asks. The read after connecting doesn't cover sends, Talk Back destinations, slot bypass or rack In / Out.

**Evidence:**

```ts
// src/main.ts:532-561
		s.on('ready', (version: string | null) => {
			failing = false
			this.surfaceAsked.clear()
			this.surfaceModel.reset()
			this.surfaceKeys.clear()
			this.nextSurfaceSlot = 1
			this.surfaceHeld.clear()
			this.surfaceKeysDown.clear() // the driver lets go of the keys of a client that disconnects
			this.checkFeedbacks('surfaceFunctionHeld', 'surfaceKeyHeld')
			// Flip state comes from eMotion's InterMapper messages; names and counts from the tracks.
			s.write('sub im 1')
			s.write('sub meters 1')
			// Driver 0.1.24+: the page eMotion shows, its version, the session's scenes.
			s.write('page')
			s.write('appinfo')
			s.requestScenes()
			// Driver 0.1.25+: the user key definitions eMotion announced (MyRemote's keys among them).
			s.write('ukdata')
			// Driver 0.1.27+: the Modes preset each mixer shows, and the session's preset names.
			s.write('modepreset')
			s.write('mixlayer')
			this.surfaceRequestModeNames(0)
			for (const key of this.surfaceMeterRefs.keys()) {
				const [tt, track] = key.split('.').map(Number)
				s.registerMeters(tt, track, METER_OUT_MASK)
			}
			this.surfacePluginsAsked.clear()
			for (const a of this.surfaceModel.probeAddresses()) s.getx(a)
			// Strips, racks and groups are read once the names say which tracks exist.
			this.surfaceProbed = false
```

```ts
// src/main.ts:1496-1508
	surfaceValue(a: ControlAddress): number | null {
		const key = controlKey(a)
		const c = this.surfaceControls.get(key)
		if (c) return c.value
		if (this.surface?.isReady() && !this.surfaceAsked.has(key)) {
			this.surfaceAsked.add(key)
			// Plugin slots, their parameters and names only have raw values; on / off controls are
			// read in real-world mode (raw reads of them can be wrong right after plugin-slot reads).
			if (a.group === 4 || a.group === 8) this.surface.getx(a)
			else this.surface.getReal(a)
		}
		return null
	}
```

```ts
// src/main.ts:787-816
	private surfaceProbeDesk(s: SurfaceClient): void {
		for (const t of SURFACE_TRACK_TYPES) {
			if (!STRIP_TYPES.includes(t.tt)) continue
			for (const tr of this.surfaceModel.list(t.tt)) {
				const i = tr.track
				s.getReal(strip.fader(t.tt, i))
				s.getReal(strip.mute(t.tt, i))
				s.getReal(strip.solo(t.tt, i))
				if (!RACK_TYPES.includes(t.tt)) continue
				for (let slot = 0; slot < RACK_SLOTS; slot++) {
					s.getx(strip.slotName(t.tt, i, slot))
					s.getx(strip.slotCode(t.tt, i, slot))
				}
			}
		}
		for (let g = 0; g < MUTE_GROUPS; g++) s.getReal(muteGroupAddress(g))
		s.getReal(MUTE_ALL)
		// What the MyRemote mode also showed: pan / width / rotation and colour of every strip, the
		// input section of every channel (bank, preamp gain and +48 V of both banks, trim, polarity).
		for (const t of SURFACE_TRACK_TYPES) {
			for (const tr of this.surfaceModel.list(t.tt)) {
				s.getx(colorAddress(t.tt, tr.track))
				if (!STRIP_TYPES.includes(t.tt)) continue
				s.getReal(pan.pan(t.tt, tr.track))
				s.getReal(pan.width(t.tt, tr.track))
				s.getReal(pan.rotate(t.tt, tr.track))
			}
		}
		for (const tr of this.surfaceModel.list(0)) {
			s.getReal(input.bank(tr.track))
```

```ts
// src/main.ts:334
			this.surfaceControls.clear()
```

**Confirm by:** In Companion Surface mode, light a \"send is on\" button, then break only the network link between Companion and the desk. Switch that send off in eMotion and restore the link. The status returns to OK, but the button stays lit and the first Toggle press sends \"off\" again. In the code, `surfaceControls.clear()` appears only in `configUpdated()` (src/main.ts:334), not in the `ready` handler.

**Fix:** Clear the stored values together with the rest when a new connection is ready.

```ts
s.on('ready', (version) => {
	this.surfaceAsked.clear()
	this.surfaceControls.clear()
	this.surfaceModel.reset()
```

## 🟡 Medium

### M1: Template files for GitHub are missing

- **Source:** 🤖 [template/github-files-missing](../../rules/template/github-files-missing.md) (scripted check)
- **File:** `.github/workflows/release.yaml`
- **Template:** [`.github/workflows/release.yaml`](https://github.com/bitfocus/companion-module-template-ts/blob/a191be4d8d25b18d402d573723a4894bf0e079b1/.github/workflows/release.yaml) in `companion-module-template-ts` at `a191be4`

**What goes wrong:** Without the template's workflows, GitHub doesn't check the module on every push, so a broken build shows up only after submission.

**Why it happens:** Required file is missing (tracked by the template)

**Fix:** Copy the missing files from the template.

### M2: The "Internally routed to destination" feedback doesn't follow aux sends

- **Source:** 🔎 [definitions/feedbacks-are-refreshed](../../rules/definitions/feedbacks-are-refreshed.md)
- **Classification:** 🆕 NEW
- **File:** [`src/main.ts:1453-1480`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/main.ts#L1453-L1480), [`src/surface-parity.ts:550-556`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/surface-parity.ts#L550-L556), [`src/surface-parity.ts:418-422`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/surface-parity.ts#L418-L422)

**What goes wrong:** This affects users in Companion Surface mode who add the feedback "Strip: Internally routed to destination" with the destination "Aux (FX / Monitor send)". When the send from Ch 1 to Mon 1 is switched on or off, on the desk or with the action "Strip: Internal route (Patch > Internal)", the button keeps its old colour. It only catches up when something else refreshes all feedbacks, for example a renamed strip. Other destinations, such as group buses and matrices, aren't affected, and neither is the feedback "Send: Is on".

**Why it happens:** For an aux destination, this feedback reads the state of the send instead of a route. When a send changes, the module calls `scheduleSurfaceFeedbacks()`, which tells Companion which feedbacks to check again. `surfaceRouted` is missing from that list. It's only checked after route messages and route changes, and aux destinations don't use those.

**Fix:** Add `surfaceRouted` to the list in `scheduleSurfaceFeedbacks()`.

```ts
this.checkFeedbacks(
	// …
	'surfaceSendOn',
	'surfaceRouted',
	'surfaceTbAssigned',
	// …
)
```

## 💡 Nice to Have

### N1: The Companion Surface password is readable in the connection settings and in exports

- **Source:** 🔎 [api-v1/secrets-are-masked](../../rules/api-v1/secrets-are-masked.md)
- **Classification:** 🆕 NEW
- **File:** [`src/config.ts:164-171`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/config.ts#L164-L171), [`src/main.ts:117-124`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/main.ts#L117-L124), [`src/main.ts:527`](https://github.com/bitfocus/companion-module-waves-lv1/blob/6c5331eae7d2cc0bc8fa73f1d977156ffbeccb52/src/main.ts#L527)

**What goes wrong:** This affects users who set a password for the Companion Surface driver. The text in "Password (blank = none)" is shown in full to anyone who opens the connection settings. It is also saved as readable text in exported configurations. Users without a password and users in MyRemote mode aren't affected.

**Why it happens:** The field is a normal `textinput`, so its value is stored with the other settings. Companion has a separate field type for passwords, `secret-text`, which keeps the value in its own secrets store. The module declares no secrets (`secrets: undefined`).

**Fix:** Make the field a `secret-text` and read the password from the `secrets` argument of `init()` and `configUpdated()`. If people already use a 2.x version, add an upgrade script that moves the saved password from the config to the secrets.

```ts
{
	type: 'secret-text',
	id: 'surfacePassword',
	label: 'Password (blank = none)',
	width: 3,
	default: '',
	isVisibleExpression: surfaceOnly,
}
```

## 📝 Additional Notes

- Findings of the v1.2.0 review:
  - C1: fixed. The scripted check no longer reports it.
  - H1: fixed. The scripted check no longer reports it.
  - H2: still open. The scripted check still reports it.
  - L1: fixed. After clearing the old desk's state, the restart branch of `configUpdated()` now refreshes the variables and calls `checkAllFeedbacks()` (src/main.ts:367-373).
  - L2: fixed. `rediscoverPort()` now also moves the I/O-patch connection to the new port (src/main.ts:1622), and that connection's first error in each outage is logged at `warn`.
  - L3: fixed. The restart branch now resets `consoleMajor` and `consoleVersion` to null (src/main.ts:362-363), and the following `updateVariables()` blanks `console_version`.
  - L4: fixed. `balance` and `stereo` now start as null (src/main.ts:2386-2387), and the variables stay blank until the desk reports a value (src/variables.ts:113-114, 191).
  - L5: fixed. The internal route fields now use `isVisibleExpression` (src/tracks.ts:456-473), and no `isVisible` functions or `isVisibleData` remain in the source.

## ❓ Assumptions to Confirm

| # | Assumption | Based on | Affects |
| --- | --- | --- | --- |
| A1 | The driver doesn't send the current value of every control by itself when a client connects or a session loads. If it did, the old values would be overwritten. | The `ready` handler and `surfaceProbeDesk()` explicitly read names, faders, mutes, solos and groups after each connect, and the comment at src/main.ts:569 says "Feedback callbacks request the values they do not know yet". The only full dump the code mentions is for one strip when a channel is selected (src/main.ts:1447). | [H2](#h2-after-a-reconnect-send-talk-back-and-plugin-bypass-buttons-can-show-the-old-state-and-toggle-the-wrong-way) |
