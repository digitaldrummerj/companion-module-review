# Review: companion-module-ableton-osc v2.1.0

| Field | Value |
| --- | --- |
| **Module** | [companion-module-ableton-osc](https://github.com/bitfocus/companion-module-ableton-osc) |
| **Scope** | `tag` (`v2.0.0..v2.1.0`) |
| **Version** | v2.1.0 ([`f64fa68`](https://github.com/bitfocus/companion-module-ableton-osc/commit/f64fa68f3d08549c59138d998550eb15234f10f4)) |
| **Release** | Update — last published v2.0.0 |
| **API** | 2.1 (base 2.1.2, yarn.lock) — requires Companion 5.0+ |
| **Template** | `companion-module-template-js` @ `89da037` (2026-11-01) |
| **Reviewed** | 2026-11-19 |

## Verdict: ✅ Approved

## ❓ Assumptions

Some findings depend on assumptions the reviewers couldn't check. They're listed in [❓ Assumptions to Confirm](#-assumptions-to-confirm) at the end of this review.

## 📋 Issues

### Non-blocking

- [ ] [M1: Clip Warping and Clip Looping buttons stay off after the first reply for a clip](#m1-clip-warping-and-clip-looping-buttons-stay-off-after-the-first-reply-for-a-clip)
- [ ] [L1: Connection status can stay on Connection failure while Ableton Live is answering](#l1-connection-status-can-stay-on-connection-failure-while-ableton-live-is-answering)
- [ ] [L2: After changing Target IP or Port, device parameter variables and Device Active buttons stop updating](#l2-after-changing-target-ip-or-port-device-parameter-variables-and-device-active-buttons-stop-updating)
- [ ] [L3: A raw OSC query for Live's CPU load no longer fills its raw variables](#l3-a-raw-osc-query-for-lives-cpu-load-no-longer-fills-its-raw-variables)
- [ ] [L4: Disabling the connection while Live streams meters restarts timers that destroy already cleared](#l4-disabling-the-connection-while-live-streams-meters-restarts-timers-that-destroy-already-cleared)
- [ ] [NR1: A routine dependency update can move the module to a newer Companion API](#nr1-a-routine-dependency-update-can-move-the-module-to-a-newer-companion-api)

## 🟡 Medium

### M1: Clip Warping and Clip Looping buttons stay off after the first reply for a clip

- **Source:** 🔎 QA reviewer
- **Classification:** 🆕 NEW
- **File:** [`src/main.js:962-1021`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/main.js#L962-L1021), [`src/main.js:1329-1379`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/main.js#L1329-L1379), [`src/feedbacks.js:91-92`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/feedbacks.js#L91-L92)

**What goes wrong:** Take a button with the "Clip Warping" (or "Clip Looping") feedback on clip 1-1. The first time the user presses "Clip - Get Info (Loop/Warp)" or "Clip - Warping Toggle" for that clip after the connection starts, Live answers "warping = On". The `$(ableton:clip_warping_1_1)` variable does become "On" about 100 ms later, but the button does not light up; it only shows the right state after a second press. The same happens for every clip and for looping ([A3](#-assumptions-to-confirm)). Anything else that reads a just-created variable right away is affected the same way: on the first "Project - Scan", parameter labels for tracks beyond 8 can come out as "Track 12 > Reverb > Decay" instead of the real track name.

**Why it happens:** New in 2.1.0, the module holds back the value of a variable whose definition hasn't been sent to Companion yet, and sends it with the definitions on a 100 ms timer. The warping and looping handlers create the variable, set its value (which is held back) and ask Companion to re-check the feedback straight away. The feedback reads the variable back from Companion, which doesn't have the value yet, so the feedback is off. When the timer later sends the value, nothing asks Companion to re-check the feedback, so the button stays wrong until the next warping/looping message.

**Evidence:**

```js
// src/main.js:968-991
				const varId = `clip_warping_${track + 1}_${clip + 1}`
				this.checkVariableDefinition(varId, `Clip Warping ${track + 1}-${clip + 1}`)
...
					// Normal update from GET request
					this.setVariableValues({ [varId]: warping ? 'On' : 'Off' })
				}

				this.checkFeedbacks('clip_warping')

// src/main.js:1362-1378
	setVariableValues(values) {
		if (this.pendingVariableIds.size === 0) {
			super.setVariableValues(values)
			return
		}
		...
			if (this.pendingVariableIds.has(id)) {
				this.pendingVariableValues[id] = value

// src/feedbacks.js:91-92
				const varId = `clip_warping_${track}_${clip}`
				return self.getVariableValue(varId) === 'On'
```

**Fix:** make held-back values readable, or re-check the feedbacks once they are sent. For example, override `getVariableValue(id)` to return `this.pendingVariableValues[id]` while `this.pendingVariableIds.has(id)`, and fall back to `super.getVariableValue(id)` otherwise. As an alternative, or in addition, call `this.checkFeedbacks('clip_warping', 'clip_looping')` after the flush in the `variableDefinitionsTimer` callback. Keeping warping/looping state in maps (like `trackMutes`) instead of reading it back from variables would also fix the feedbacks.

## 🟢 Low

### L1: Connection status can stay on Connection failure while Ableton Live is answering

- **Source:** 🔎 protocol reviewer
- **Classification:** 🆕 NEW
- **File:** [`src/main.js:343-353`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/main.js#L343-L353), [`src/main.js:440-447`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/main.js#L440-L447)

**What goes wrong:** A user controls Ableton Live on another computer, for example Target IP 192.168.1.20. The network drops for a couple of seconds (Wi-Fi roam, switch or cable blip), so one OSC send fails with a socket error and the connection turns red with "Connection failure: send EHOSTUNREACH 192.168.1.20:11000" ([A4](#-assumptions-to-confirm)). When the network comes back within 5 seconds, Live answers again: meters, "Clip Playing" and "Track Mute" feedbacks and every button keep working. The status still shows "Connection failure" and only goes back to OK after Live has been silent for 5 seconds (or the settings are saved). That breaks the HELP promise "Connection status follows Live" and can send the operator troubleshooting a connection that works.

**Why it happens:** The new liveness logic only sets the status back to OK when a message arrives while the module thinks Live is unreachable. A socket error marks the connection as failed but leaves the module's "Live is reachable" flag set, so the next replies from Live never clear the failure. The liveness timer only steps in after 5 s without any message.

**Fix:** in the socket-error branch of the `error` handler, also set `this.liveReachable = false`, so the next message from Live goes through `markLiveReachable()` and sets the status back to OK. Alternatively, report Connection failure only for bind errors (`err.syscall === 'bind'`, e.g. Receive Port already in use) and log send errors as warnings, as is done for packet errors.

### L2: After changing Target IP or Port, device parameter variables and Device Active buttons stop updating

- **Source:** 🔎 QA reviewer
- **Classification:** 🔙 REGRESSION
- **File:** [`src/main.js:186-208`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/main.js#L186-L208), [`src/main.js:215-235`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/main.js#L215-L235), [`src/main.js:332-341`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/main.js#L332-L341), [`src/actions.js:29-40`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/actions.js#L29-L40)

**What goes wrong:** A user has variables created with "Create Variable for this parameter?" (for example `$(ableton:device_param_2_1_3)`) and "Device (Plugin) Active" buttons, then changes the connection's Target IP or Target Port, for example from 127.0.0.1 to the show machine. In 2.0.0 every parameter subscription was sent again to the new target when the port opened; in 2.1.0 they are all dropped. "Device (Plugin) Active" buttons stay frozen until a "Project - Scan", and monitored `device_param_*` variables for non-On/Off parameters keep their old value even after a scan, until the user presses a Step action or re-selects the parameter.

**Why it happens:** When the target changes, the module first tells the old Live to stop sending parameter values, and in doing so empties its list of parameter subscriptions. The new port then replays that list to the new Live, but the list is now empty. A scan only re-subscribes the first parameter of each device, and the action that creates a parameter variable skips variables it has already created, so those are never re-subscribed.

**Fix:** keep the list across the target change. In `configUpdated()`, copy the keys before releasing (`const keys = [...this.activeParameterListeners]`), call `releaseSubscriptions()`, then put them back (`keys.forEach((k) => this.activeParameterListeners.add(k))`); the new port's `ready` handler then replays them to the new target. Alternatively, clear `monitoredDeviceParameters` together with the listeners so the next action re-subscribes.

### L3: A raw OSC query for Live's CPU load no longer fills its raw variables

- **Source:** 🔎 QA reviewer
- **Classification:** 🔙 REGRESSION
- **File:** [`src/main.js:1188-1190`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/main.js#L1188-L1190)

**What goes wrong:** A user who shows Live's CPU load on a button sends "OSC - Send Raw Command" with Address `/live/application/get/average_process_usage` and displays `$(ableton:raw_live_application_get_average_process_usage)` or `$(ableton:last_raw_response)`. In 2.0.0 these variables updated. After upgrading to 2.1.0 the reply is dropped without any message: the raw variable is never created and "Last Raw Response" does not change. The debug log is the only sign that the reply arrived.

**Why it happens:** To stop AbletonOSC's unsolicited startup messages from creating raw variables, the release ignores every `/live/application/get/average_process_usage` message, including replies to the user's own raw requests.

**Fix:** only ignore the message when it is unsolicited. For example, remember the addresses sent by the "OSC - Send Raw Command" action in a short-lived set and pass matching replies to `handleRawOscResponse`, or ignore `average_process_usage` only within a few seconds after `/live/startup`.

### L4: Disabling the connection while Live streams meters restarts timers that destroy already cleared

- **Source:** 🔎 QA reviewer
- **Classification:** 🆕 NEW
- **File:** [`src/main.js:131-184`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/main.js#L131-L184), [`src/main.js:332-341`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/main.js#L332-L341), [`src/main.js:1107-1114`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/main.js#L1107-L1114), [`src/main.js:1526-1557`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/src/main.js#L1526-L1557)

**What goes wrong:** When the user disables or deletes the connection while Live is streaming meters, the module keeps reacting to OSC for about 50 ms after it has stopped its timers. It starts the meter flush timer (50 ms) again, possibly the UI-update timer (250 ms / 1 s), and, if the port finishes opening in that window, the 2 s liveness check too. After `destroy()` returns, the module still sends variable values, feedback checks and action/feedback/preset definitions to Companion. There is usually no visible effect, because Companion stops the module's process, but `destroy()` should leave nothing running.

**Why it happens:** `destroy()` clears the timers first, then waits 50 ms so the "stop sending" messages to Live can leave before the socket closes. During that wait the socket's `message` and `ready` listeners are still attached, so incoming meter values and a late `ready` create new timers that nothing clears. Only the variable bookkeeping and the scan loop check whether the module is being destroyed.

**Fix:** stop reacting to inbound traffic before the wait. In `destroy()`, call `this.oscPort.removeAllListeners('message')` and `this.oscPort.removeAllListeners('ready')` before `releaseSubscriptions()`, or return early from the `message`/`ready` handlers when `this.destroyed` is true. Clearing the timers after the wait instead of before it also works.

## 🔮 Next Release

### NR1: A routine dependency update can move the module to a newer Companion API

- **Source:** 🔎 compliance reviewer — verified
- **Classification:** 🆕 NEW
- **File:** [`package.json:21`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/package.json#L21)

**What goes wrong:** Users see nothing different today, because `yarn.lock` holds the Companion module library (`@companion-module/base`) at 2.1.2. The problem comes later. The next `yarn up` or lockfile refresh can pull in version 2.2.x of that library, which silently moves the module to API 2.2 (Companion 5.1+), while the manifest, the docs and this review still describe an API 2.1 module that runs on Companion 5.0. If a user on Companion 5.0 then reports that the module won't load, or that "Clip - Fire" behaves differently, the cause is a dependency range that never matched the template ([A1](#-assumptions-to-confirm)). The lockfile is also one patch behind the template's minimum (2.1.2 instead of 2.1.3).

**Why it happens:** This release moved the module onto the API 2.1 JS template (ES modules, `src/`, Node 26, `"type": "module"`, a newer `@companion-module/tools`) but kept the old caret range (`^2.1.2`, any 2.x) on the library dependency. The template writes it as a tilde range (`~2.1.3`, only 2.1.x) so the API level only changes when the maintainer chooses to. The line itself is unchanged since v2.0.0; it is reported here because the template checks cover the whole `package.json` under every scope, and this release edited `package.json` to align it with the 2.1 template ([A2](#-assumptions-to-confirm)). The validator does not compare dependency ranges, so the compliance check reports it.

**Evidence:**

```json
// companion-modules-reviewing/companion-module-ableton-osc/package.json:16-23 (v2.1.0)
  "engines": {
    "node": "^26",
    "yarn": "^4"
  },
  "dependencies": {
    "@companion-module/base": "^2.1.2",
    "osc": "^2.4.4"
  },
```

```json
// companion-module-templates/companion-module-template-js/package.json:19-21 (API 2.1 JS template @ 89da037)
	"dependencies": {
		"@companion-module/base": "~2.1.3"
	},
```

```text
// companion-modules-reviewing/companion-module-ableton-osc/yarn.lock:8-10
"@companion-module/base@npm:^2.1.2":
  version: 2.1.2
  resolution: "@companion-module/base@npm:2.1.2"
```

```diff
// git diff v2.0.0..v2.1.0 -- package.json (excerpt): this release aligned package.json with the 2.1 template but left the base line alone
-  "main": "main.js",
+  "main": "src/main.js",
+  "type": "module",
...
-    "node": "^22.20",
+    "node": "^26",
...
-    "@companion-module/tools": "^3.0.2",
+    "@companion-module/tools": "^3.1.0",
```

```text
// template history (git log -p -- package.json in companion-module-template-js)
COMMIT 327e2a5 2026-10-08 chore: update module-base to 2.1
-		"@companion-module/base": "~2.0.4"
+		"@companion-module/base": "~2.1.3"
(every earlier template revision also uses "~", so the reference has always used a tilde)
```

**Confirm by:** open [`package.json:21`](https://github.com/bitfocus/companion-module-ableton-osc/blob/f64fa68f3d08549c59138d998550eb15234f10f4/package.json#L21) and look for `"@companion-module/base": "^2.1.2"` (caret). Compare it with `companion-module-template-js/package.json:20` at `89da037`, which has `"~2.1.3"` (tilde).

**Fix:** in the next release, pin the library to API 2.1 the way the template does, then refresh the lockfile so it resolves 2.1.3 or a later 2.1.x.

```json
"@companion-module/base": "~2.1.3"
```

Run `yarn install` and commit the updated `yarn.lock`. While you are there, you can also bring the other template values up to date (same caret style, newer minimums): `"@companion-module/tools": "^3.1.1"`, `"prettier": "^3.9.9"` and `"packageManager": "yarn@4.18.1"`.

## ❓ Assumptions to Confirm

| # | Assumption | Based on | Affects |
| --- | --- | --- | --- |
| A1 | A future build that resolves `@companion-module/base` 2.2.x would be tagged as API 2.2 and need Companion 5.1+, so Companion 5.0 users could no longer load the module | the companion-v2-api-compliance version table (API 2.1 = Companion 5.0+, API 2.2 = Companion 5.1+); Companion's own version-compatibility code not checked. The finding itself rests on the verified template mismatch | [NR1](#nr1-a-routine-dependency-update-can-move-the-module-to-a-newer-companion-api) |
| A2 | The template/`package.json` comparison applies to a tag-scoped review even when the line itself did not change in this release (`^2.1.2` is the same in v2.0.0) | review-companion-module SKILL.md:90 ("apply regardless of scope") and compliance-reviewer.md:31 ("under every scope"); if the comparison is meant to be tag-scoped only, this is pre-existing and out of scope | [NR1](#nr1-a-routine-dependency-update-can-move-the-module-to-a-newer-companion-api) |
| A3 | After `checkFeedbacks()`, Companion runs the feedback callback within a few milliseconds (well inside the 100 ms hold window), and does not re-run a feedback by itself when a module variable that the callback reads through `getVariableValue` changes | the base package only forwards `checkFeedbacks`/`getVariableValue` to the host; the host's scheduling and variable-dependency tracking are not in the module tree | [M1](#m1-clip-warping-and-clip-looping-buttons-stay-off-after-the-first-reply-for-a-clip) |
| A4 | A short network outage (under the 5 s liveness timeout) makes the OS return an error from a UDP send (e.g. ENETUNREACH, or EHOSTUNREACH/EHOSTDOWN after an ARP failure on macOS), which Node passes on as an `error` with a `code` | Node dgram send errors carry a `code` and osc.js re-emits them as `error` (`node_modules/osc/src/platforms/osc-node.js`); whether a given OS raises one during a brief outage was not reproduced | [L1](#l1-connection-status-can-stay-on-connection-failure-while-ableton-live-is-answering) |
