# Review: twoloox-pandorasbox v3.1.7

| Item | Detail |
| --- | --- |
| **Module** | `companion-module-twoloox-pandorasbox` |
| **Repository** | [bitfocus/companion-module-twoloox-pandorasbox](https://github.com/bitfocus/companion-module-twoloox-pandorasbox) |
| **Scope** | `tag` (`v3.1.6..v3.1.7`) |
| **Version** | v3.1.7 (`c6cfb6a`) |
| **Release** | Update — last published v3.1.6 |
| **API** | 2.1 (base 2.1.3, yarn.lock) — requires Companion 5.0+ |
| **Template** | `companion-module-template-ts` @ `e0d42b7` (2026-10-11) |
| **Review date** | 2026-11-19 |

## Verdict: ✅ Approved

## ❓ Assumptions

Some findings depend on assumptions the reviewers couldn't check. They're listed in [❓ Assumptions to Confirm](#-assumptions-to-confirm) at the end of this review.

## 📋 Issues

### Non-blocking

- [ ] [NR1: The build can break when TypeScript ships a new minor version, because package.json doesn't lock it like the template](#nr1-the-build-can-break-when-typescript-ships-a-new-minor-version-because-packagejson-doesnt-lock-it-like-the-template)

## 🔮 Next Release

### NR1: The build can break when TypeScript ships a new minor version, because package.json doesn't lock it like the template

- **Source:** 🔎 compliance reviewer — verified
- **Classification:** 🆕 NEW (template check: template checks cover the whole module under every scope; the line itself is unchanged since the 3.1 beta, `e8867d4`)
- **File:** [`package.json:41`](https://github.com/bitfocus/companion-module-twoloox-pandorasbox/blob/c6cfb6a1fc32345a6cc5c9fa4632adb485efd979/package.json#L41)

**What goes wrong:** Users see nothing different in Companion. The difference shows up when the module is built. The TypeScript version range `^6.0.3` lets a fresh install or a lockfile refresh pull in TypeScript 6.1, 6.2 and later. TypeScript minor releases often add stricter checks, so `yarn build` or `yarn package` can start failing for you or a contributor even though the module's code hasn't changed. The official template locks the minor version with `~6.0.3` for exactly this reason.

**Why it happens:** In `package.json` a `^` range allows any newer 6.x version, while a `~` range allows only 6.0.x patch releases. The API 2.1 TypeScript template uses `~` for `typescript`; this module uses `^`. The automatic template check confirms that the template's dev dependencies are present, but not how their version ranges are written, so only the manual review caught this.

**Evidence:**

```json
// package.json:33-43 (module @ v3.1.7)
  "devDependencies": {
    "@companion-module/tools": "^3.1.0",
    "@types/node": "^26.6.4",
    "eslint": "^10.12.0",
    "husky": "^9.1.7",
    "lint-staged": "^17.6.0",
    "prettier": "^3.8.1",
    "rimraf": "^6.0.1",
    "typescript": "^6.0.3",
    "typescript-eslint": "^8.71.1"
  },
```

```json
// companion-module-template-ts/package.json:28-38 (template @ e0d42b7)
	"devDependencies": {
		"@companion-module/tools": "^3.1.1",
		"@types/node": "^26.6.4",
		"eslint": "^10.12.0",
		"husky": "^9.1.7",
		"lint-staged": "^17.6.0",
		"prettier": "^3.9.9",
		"rimraf": "^6.1.3",
		"typescript": "~6.0.3",
		"typescript-eslint": "^8.71.0"
	},
```

**Confirm by:** open [`package.json:41`](https://github.com/bitfocus/companion-module-twoloox-pandorasbox/blob/c6cfb6a1fc32345a6cc5c9fa4632adb485efd979/package.json#L41) (`"typescript": "^6.0.3"`) and the template's `package.json:36` (`"typescript": "~6.0.3"`): caret versus tilde.

**Fix:** in the next release, change the TypeScript dev dependency to the template's range, run `yarn install` so `yarn.lock` records the new `~6.0.3` entry, and commit both files.

```json
"typescript": "~6.0.3",
```

## ❓ Assumptions to Confirm

| # | Assumption | Based on | Affects |
| --- | --- | --- | --- |
| A1 | Template checks such as the `package.json` version ranges apply to the whole module under every scope, so a template difference is reported in a `tag` review even when the line didn't change in this release | the review rules say template checks are full-module checks that apply regardless of scope; the verifier's own tag-scope rule would treat an unchanged line as out of scope | [NR1](#nr1-the-build-can-break-when-typescript-ships-a-new-minor-version-because-packagejson-doesnt-lock-it-like-the-template) |
