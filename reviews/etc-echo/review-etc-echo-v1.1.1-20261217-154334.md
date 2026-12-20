# Review: companion-module-etc-echo v1.1.1

| Field | Value |
| --- | --- |
| **Module** | `companion-module-etc-echo` |
| **Version** | v1.1.1 |
| **Release** | Update — last published v1.0.1 |
| **API** | 1 (base 1.15.1, yarn.lock) |
| **Template** | [`companion-module-template-js-v1` @ `9e222b4`](https://github.com/bitfocus/companion-module-template-js/tree/9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1) (2026-03-26, pinned) · `.yarnrc.yml` from [`companion-module-template-js` @ `b739c3e`](https://github.com/bitfocus/companion-module-template-js/tree/b739c3ee846a82c3fcd925e606bb6fff7fcc7615) (2026-12-16) |
| **Scope** | Changes since v1.0.1 |
| **Commit** | [`70645d6`](https://github.com/bitfocus/companion-module-etc-echo/tree/70645d6665ef48aea772d1bad4143b9f932fc358) |
| **Review date** | 2026-12-17 |

## Verdict: ❌ Changes Required

## 📋 Issues

### Blocking

- [ ] [C1: Source files sit outside src/](#c1-source-files-sit-outside-src)
- [ ] [C2: Repository.url doesn't point at the Bitfocus repository](#c2-repositoryurl-doesnt-point-at-the-bitfocus-repository)
- [ ] [H1: The help page doesn't explain the connection settings](#h1-the-help-page-doesnt-explain-the-connection-settings)

## 🔴 Critical

### C1: Source files sit outside src/

- **Source:** 🤖 [template/source-in-src](../../rules/template/source-in-src.md) (scripted check)
- **File:** [`main.js`](https://github.com/bitfocus/companion-module-etc-echo/blob/70645d6665ef48aea772d1bad4143b9f932fc358/main.js)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-js/blob/9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1/package.json), [`companion/manifest.json`](https://github.com/bitfocus/companion-module-template-js/blob/9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1/companion/manifest.json) in `companion-module-template-js` at `9e222b4`

**What goes wrong:** People looking for the module's code look in `src/`, and the shared lint and build settings only cover that folder.

**Why it happens:** Source file at module root — all source must be under src/

**Fix:** Move the files to `src/`, then update `main` in `package.json` and `runtime.entrypoint` in `companion/manifest.json`.

### C2: Repository.url doesn't point at the Bitfocus repository

- **Source:** 🤖 [package/repository](../../rules/package/repository.md) (scripted check)
- **File:** [`package.json`](https://github.com/bitfocus/companion-module-etc-echo/blob/70645d6665ef48aea772d1bad4143b9f932fc358/package.json)
- **Template:** [`package.json`](https://github.com/bitfocus/companion-module-template-js/blob/9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1/package.json) in `companion-module-template-js` at `9e222b4`

**What goes wrong:** Links to the module's code and issues lead to the wrong place.

**Why it happens:** repository.url 'git+<https://github.com/zklosko/companion-module-etc-echo.git>' should be 'git+<https://github.com/bitfocus/companion-module-etc-echo.git>'

**Fix:** Use the Bitfocus repository address.

## 🟠 High

### H1: The help page doesn't explain the connection settings

- **Source:** 🔎 [docs/help-is-useful](../../rules/docs/help-is-useful.md)
- **Classification:** ⚠️ PRE-EXISTING
- **File:** [`companion/HELP.md:5-20`](https://github.com/bitfocus/companion-module-etc-echo/blob/70645d6665ef48aea772d1bad4143b9f932fc358/companion/HELP.md#L5-L20), [`src/config.js:16-63`](https://github.com/bitfocus/companion-module-etc-echo/blob/70645d6665ef48aea772d1bad4143b9f932fc358/src/config.js#L16-L63)

**What goes wrong:** A user who adds the connection sees Target IP, Network Interface, Send Port, Listen Port and Default Fade Time, but the help page mentions none of them. It explains what to enter on the Echo interface and how to make a trigger, and then says "Once the module is configured correctly". It doesn't say that Target IP is the address of the Echo interface, or that Listen Port must match the UDP port entered there. A user who gets this wrong sees no feedback on their buttons and finds no answer on the page. This release also removed the list of what the module can do.

**Why it happens:** `companion/HELP.md` only covers the device side and the sync trigger. The five settings in `src/config.js` aren't described there, and the section "Available Commands" was deleted in this release.

**Evidence:**

```markdown
### Getting Started

The EII must be configured to talk to the device Companion is running on in order to recieve feedback.

On the device, go to Setup > Interface Config > Subscriptions and enter the following under one of the subscriber entries:

- The IP address of the computer Companion is running on
- `04703` for the UDP port
- Change the EOM setting to `CR`

Once the module is configured correctly and connected, set up a trigger to get sync data every five seconds. This is highly recommended if the Echo system has multiple control stations or keypads.

In Companion, go to Triggers > Add Trigger and fill out the following:

- Events: Time Interval (5 seconds)
- Actions: `<etc-echo>` > Sync
```

```js
// src/config.js:16-45
export const configFields = [
	{
		type: 'textinput',
		id: 'host',
		label: 'Target IP',
		width: 6,
		regex: Regex.IP,
		required: true,
	},
	{
		type: 'dropdown',
		id: 'selfIP',
		label: 'Network Interface',
		tooltip: 'Select the network interface used for connecting to Echo. This will be used to collect feedbacks.',
		choices: interfaces,
		default: interfaces[0].id,
		width: 6,
		required: true,
	},
	{
		type: 'textinput',
		id: 'port',
		label: 'Send Port',
		default: '4703',
		tooltip: 'Default port is 4703',
		width: 6,
		regex: Regex.PORT,
		required: true,
	},
	{
```

**Confirm by:** Open the help page of the connection in Companion and look for an explanation of Target IP, Network Interface and Listen Port.

**Fix:** Add a section about the connection settings to `companion/HELP.md`, and bring back a short list of what the module can do.

```md
### Connection settings

- **Target IP**: the IP address of the Echo Integration Interface
- **Network Interface**: the network connection of the Companion computer that reaches the interface
- **Send Port**: the UDP port the interface listens on (default 4703)
- **Listen Port**: the UDP port entered under Subscriptions on the interface (default 4703)
- **Default Fade Time**: the fade time in seconds used by the ready-made preset buttons

### What you can do

- Activate presets, turn a space off, activate and deactivate sequences, set zone intensities
- Show the active preset, the space off status and zone intensities on buttons
- Use the Sync action to read the current values. Turn on "Get values for all spaces" if you use more than one space
```
