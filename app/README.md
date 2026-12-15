# Review desk

A page on your own computer for reviewing Companion modules: it runs the [rules](../rules/README.md), lets you edit the findings, and writes the review. Claude does the reading, with your own Claude plan. No plugins or skills are needed.

## Start

You need [Claude Code](https://claude.com/claude-code) (signed in with your plan), the [GitHub CLI](https://cli.github.com) (`gh auth login`), PowerShell 7, Yarn (`corepack enable`) and Node 22.18 or later.

```bash
zsh setup.zsh --skip-plugin-install   # once: git hook and module templates
cd app
npm install                           # once, and after an update
npm start
```

The page opens in your browser. Settings shows whether anything is missing. The address has a key in it, so other programs can't use the page; `npm start` shows it again.

### From another device

```bash
npm run start:network
```

This does the same as `npm start`, and also answers other devices: over Tailscale, and on the network this computer is on (it listens on 0.0.0.0). It prints an address for each. Open one of those on the other device; the key in it is needed only once per browser.

Whoever has such an address can use the app as you, which includes pushing a review, so keep it to yourself. Prefer the Tailscale address: Tailscale encrypts the connection, a local network doesn't.

The key stays the same between starts. If someone else may have seen it, stop the app, delete `.review-data/key` and start again: every old address stops working.

If the app is already running, stop it first with Ctrl+C. Only one can run at a time.

## A review

1. **Pick a version** on the left. Modules are in the portal's order, oldest first.
2. **Start review.** It takes a few minutes. You can close the page meanwhile. When you stop the app or your plan limit is reached, Resume goes on with the steps that are missing.
3. **Check the findings.** Click any text to change it. Drop what's wrong, and choose whether it may come back. "Needs your check" marks blocking findings that the second check wasn't sure about.
4. **Submit.** This commits the review with its tracker row and pushes `main`, after you click. Then follow the two steps for the portal: approving and requesting changes happen there, by you.

**Rules**, at the bottom of the list or on any finding, opens the rules in the whole window: read them, turn them off, or change them for every module or just one. Back returns to the review you came from, where you left it.

| State | Meaning |
| --- | --- |
| To review, New module | In the portal's queue, nothing done yet |
| Submitted again | You sent a review, and the maintainer submitted the same version again |
| Ready for you | The findings are ready, not sent |
| Finish in the portal | Pushed, still waiting in the portal |
| Left the queue | Not marked as sent, but no longer in the portal's queue |
| Settled | Marked ✅ in the tracker **and** no longer in the queue |

## Where things are

| Place | What |
| --- | --- |
| `reviews/` | The review files and `TRACKER.md`, always in step with the page |
| `rules/` | The rules and their settings |
| `.review-data/` | Yours only, not in git: drafts, settings, module clones, the page's key |

Every edit is saved right away. If the app isn't running, the browser keeps the text and saves it when the app is back. If someone changes a review file outside the app, the page asks which version counts.

## How a review runs

1. Clone the module at the submitted tag, and find the last published version.
2. Compare it with the official template. A script does this, so its findings are certain.
3. Install, build, lint and test a copy of it.
4. Four Claude passes (connection, behaviour, Companion API, buttons and docs), each with its own rules.
5. After a review that asked for changes: look up what became of each finding.
6. Findings about the same problem are merged. The most severe rating counts.
7. A second Claude call tries to disprove every blocking finding. What it disproves is dropped, and stays visible under Dropped.

The app copies quoted code from the module itself, so a quote is always word for word.

## Safety

Modules come from strangers, so:

- Claude can only read the module, its template and the Companion base package. It can't run commands, change files or use the internet.
- A build runs the module's code. It gets a throwaway copy, an empty home folder and none of your tokens. On macOS, a sandbox also keeps it away from your files, your keychain and other apps. On Windows and Linux there is no sandbox: turn building off in Settings if you don't want that. The app was only tried on macOS so far.
- The server only answers a page that has the key. With `npm start` it answers on this computer only, with `npm run start:network` also on the network.

## Working on the app

```bash
npm test            # needs no network; whole-run tests need pwsh and the templates
npm run typecheck
npm start -- --port 4710 --no-open
```

Set `COMPANION_REVIEW_ROOT` to another copy of the repository to try things without touching your reviews.

- `src/engine`: the review itself
- `src/server`: the local server
- `src/web`: the page
- `scripts/pwsh`: the template checks, copied from the plugin
