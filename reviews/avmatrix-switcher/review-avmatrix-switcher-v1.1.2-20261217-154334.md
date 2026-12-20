# Review: companion-module-avmatrix-switcher v1.1.2

| Field | Value |
| --- | --- |
| **Module** | `companion-module-avmatrix-switcher` |
| **Version** | v1.1.2 |
| **Release** | Update — last published v1.1.1 |
| **API** | 1 (base 1.14.1, yarn.lock) |
| **Template** | [`companion-module-template-ts-v1` @ `42609d8`](https://github.com/bitfocus/companion-module-template-ts/tree/42609d8dab515a25ec2f3b3c7adafe57aa41b7be) (2026-03-03, pinned) · `.yarnrc.yml` from [`companion-module-template-ts` @ `a191be4`](https://github.com/bitfocus/companion-module-template-ts/tree/a191be4d8d25b18d402d573723a4894bf0e079b1) (2026-12-16) |
| **Scope** | Changes since v1.1.1 |
| **Commit** | [`d3b19ef`](https://github.com/bitfocus/companion-module-avmatrix-switcher/tree/d3b19ef44446089557bc1f5ed62563c56697da1e) |
| **Review date** | 2026-12-17 |

## Verdict: ✅ Approved

## 📋 Issues

### Non-blocking

- [ ] [M1: The help page tells users to press a live switcher key to fix a button that doesn't update](#m1-the-help-page-tells-users-to-press-a-live-switcher-key-to-fix-a-button-that-doesnt-update)
- [ ] [M2: The help page no longer says which network port the switcher uses](#m2-the-help-page-no-longer-says-which-network-port-the-switcher-uses)

## 🟡 Medium

### M1: The help page tells users to press a live switcher key to fix a button that doesn't update

- **Source:** 🔎 [docs/help-is-useful](../../rules/docs/help-is-useful.md)
- **Classification:** 🆕 NEW
- **File:** [`companion/HELP.md:62`](https://github.com/bitfocus/companion-module-avmatrix-switcher/blob/d3b19ef44446089557bc1f5ed62563c56697da1e/companion/HELP.md#L62), [`src/main.ts:1634-1656`](https://github.com/bitfocus/companion-module-avmatrix-switcher/blob/d3b19ef44446089557bc1f5ed62563c56697da1e/src/main.ts#L1634-L1656)

**What goes wrong:** A user whose button shows the wrong state opens the help page and reads: "Press the matching key on the switcher once to refresh the state." For FTB, MUTE and freeze, that key changes the output. Someone who follows the tip for an FTB button during a show can fade the programme to black, only to correct a button colour. Source buttons are affected too, because pressing a PGM key can change the picture on air.

**Why it happens:** The troubleshooting tip was rewritten in this release. The old text suggested checking the Companion log, which didn't touch the output. The new text describes a key press as a harmless refresh, but the module itself treats FTB, MUTE and freeze as toggles: each press flips the state.

**Fix:** Warn that the key press changes the output, and offer a safe step first.

```md
- **A button does not update**: some firmware only reports a change after it happens. Disable and re-enable the connection to read the state again. Pressing the key on the switcher also refreshes it, but this changes the live output (for example FTB or MUTE), so don't do this during a show.
```

### M2: The help page no longer says which network port the switcher uses

- **Source:** 🔎 [docs/help-is-useful](../../rules/docs/help-is-useful.md)
- **Classification:** 🔙 REGRESSION
- **File:** [`companion/HELP.md:56-60`](https://github.com/bitfocus/companion-module-avmatrix-switcher/blob/d3b19ef44446089557bc1f5ed62563c56697da1e/companion/HELP.md#L56-L60), [`src/config.ts:3-4`](https://github.com/bitfocus/companion-module-avmatrix-switcher/blob/d3b19ef44446089557bc1f5ed62563c56697da1e/src/config.ts#L3-L4)

**What goes wrong:** A user whose connection stays disconnected behind a firewall or on a separate network opens the help page. It only says that "any firewall should allow the two to communicate". The user or their network administrator can't make a firewall rule from that, because UDP port 7000 isn't mentioned on the page or in the connection settings. Users without a firewall between Companion and the switcher aren't affected.

**Why it happens:** This release removed the protocol and port details from the help page on purpose. The previous version named UDP port 7000 and the broadcast replies, both under the configuration and under troubleshooting. The module still always uses that fixed port.

**Fix:** Put the port back in the sentence about the firewall.

```md
The Companion host and the switcher should be on the same network. Any firewall must allow outgoing UDP traffic to port 7000 on the switcher, and the replies to the device scan. The port can't be changed.
```
