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

The page opens in your browser. Settings shows whether anything is missing.

### From another device

```bash
npm run start:network
```

Same as `npm start`, but it listens on 0.0.0.0. Open one of the printed addresses on the other device. Stop a running copy first.

## A review

1. **Pick a version** on the left. Modules are in the portal's order, oldest first.
2. **Start review.** First you become the module's reviewer in the portal. If that fails, the review doesn't start and says why. If somebody else is the reviewer, the module moves to Settled as "[name] reviewing". The review itself takes a few minutes. You can close the page meanwhile. When you stop the app or your plan limit is reached, Resume goes on with the steps that are missing.
3. **Check the findings.** A finding that points at the template links the template's file at the commit the review compared against. Click any text to change it. Drop what's wrong, and choose whether it may come back. "Needs your check" marks blocking findings that the second check wasn't sure about.
4. **Ask.** At the bottom of a review you can talk with Claude about it, or use Ask on a finding. It reads the module, its template and the web, and changes the review when you tell it to: drop, rewrite, add, change the severity. Enter sends, Shift+Enter starts a new line. You can send the next message while it still answers. The conversation is kept with the review in `.review-data/`, on this computer only. It's never part of the review file, the tracker or a commit.
5. **Submit.** After you click, this commits the review with its tracker row and pushes `main`. Then Claude requests changes or approves in the portal, in your browser, as the verdict says, with the standard message, like the plugin's `review-submit`. It only acts while the version waits for review, and clicks the final button once. If that doesn't work, the review says why, with Try again and the steps to do it yourself. A review pushed before this has **Do it for me**.

**Assign yourself in the portal** makes you the module's reviewer. The portal only allows that on its web page, so Claude does it in your own browser. It needs [Claude in Chrome](https://claude.com/chrome) there, a sign-in to the portal, and only one browser with the extension open. It never takes over a module that someone else has.

**Review several**, above the list, reviews more than one version. Tick them, or let the app pick the oldest modules without a reviewer, then Start. Up to ten run at the same time, the rest waits. You are made the reviewer of all of them one after the other, also of those that still wait, so nobody else picks them up meanwhile. When your plan limit is reached, the rest stops too, and Resume all goes on later.

**Resume all** shows up above the list when more than one review stopped or failed, and goes on with all of them. Finished steps are kept. Reviews also fail when the module templates are out of date. Then the button updates the templates first. The same button is in the settings, next to the one that only updates them. Templates are never updated while a review runs.

**Rules**, at the bottom of the list or on any finding, opens the rules in the whole window: read them, turn them off, or change them for every module or just one. Back returns to the review you came from, where you left it.

| State | Meaning |
| --- | --- |
| To review, New module | In the portal's queue, nothing done yet |
| Submitted again | You sent a review, and the maintainer submitted the same version again |
| Ready for you | The findings are ready, not sent |
| Not assigned | You couldn't be made the reviewer, so the review didn't start |
| Finish in the portal | Pushed, still waiting in the portal |
| Left the queue | Not marked as sent, but no longer in the portal's queue |
| [name] reviewing | Somebody else is the reviewer. Under Settled |
| Approved, Changes required, Withdrawn | Settled: marked ✅ in the tracker **and** no longer in the queue |

## Where things are

| Place | What |
| --- | --- |
| `reviews/` | The review files and `TRACKER.md`, always in step with the page |
| `rules/` | The rules and their settings |
| `.review-data/` | Yours only, not in git: drafts, settings, module clones |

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

- During a review Claude can only read the module, its template and the Companion base package. It can't run commands, change files or use the internet. In a conversation it can also look things up on the web, and change the findings of that review.
- A build runs the module's code. It gets a throwaway copy, an empty home folder and none of your tokens. On macOS, a sandbox also keeps it away from your files, your keychain and other apps. On Windows and Linux there is no sandbox: turn building off in Settings if you don't want that. The app was only tried on macOS so far.
- With `npm start` the server answers on this computer only. With `npm run start:network`, anyone on your network can use it.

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
