# Review: companion-module-videowalrus-vogbeast v1.2.1

| Field | Value |
| --- | --- |
| **Module** | `companion-module-videowalrus-vogbeast` |
| **Version** | v1.2.1 |
| **Release** | New module — never published |
| **API** | 2.1 (base 2.1.3, yarn.lock) — requires Companion 5.0+ |
| **Template** | [`companion-module-template-js` @ `e796e27`](https://github.com/bitfocus/companion-module-template-js/tree/e796e27090ce4cd64deee78a05aacb5260b8a3f0) (2026-12-20) |
| **Scope** | Whole module (first release) |
| **Commit** | [`3d107e3`](https://github.com/bitfocus/companion-module-videowalrus-vogbeast/tree/3d107e36ac3b8eccb158f374e77663137182f186) |
| **Review date** | 2026-12-21 |

## Verdict: ❌ Changes Required

## ❓ Assumptions

Some findings depend on assumptions the reviewers couldn't check. They're listed in [❓ Assumptions to Confirm](#-assumptions-to-confirm) at the end of this review.

## 📋 Issues

### Blocking

- [ ] [H1: The "Button colour from app" feedback doesn't say which button colours it changes](#h1-the-button-colour-from-app-feedback-doesnt-say-which-button-colours-it-changes)

## 🟠 High

### H1: The "Button colour from app" feedback doesn't say which button colours it changes

- **Source:** 🔎 [api-v2/advanced-feedback-properties](../../rules/api-v2/advanced-feedback-properties.md) — verified
- **Classification:** 🆕 NEW
- **File:** [`src/feedbacks.js:14-29`](https://github.com/bitfocus/companion-module-videowalrus-vogbeast/blob/3d107e36ac3b8eccb158f374e77663137182f186/src/feedbacks.js#L14-L29), [`src/main.js:23`](https://github.com/bitfocus/companion-module-videowalrus-vogbeast/blob/3d107e36ac3b8eccb158f374e77663137182f186/src/main.js#L23)
- **Assumptions:** [A1](#-assumptions-to-confirm)

**What goes wrong:** A user adds the "Button colour from app" feedback to a button so it shows the colour set in VOG Beast. The colours work, but Companion can't tell which style properties the feedback changes. It logs a warning for this feedback, and the feedback's style override list isn't limited to background and text colour. [v2.1 API Change Log for Affected Properties](https://companion.free/for-developers/module-development/api-changes/v2.1#advanced-feedbacks-declare-affectedproperties)

**Why it happens:** `button_style` is an advanced feedback, meaning it returns its own style instead of a yes/no value. In API 2.1, base 2.1.3 makes `affectedProperties` a required key on advanced feedbacks (`feedback.d.ts:147`). This key lists the style properties the feedback can change. The definition leaves it out, even though the callback only ever returns `bgcolor` and `color`.

**Evidence:**

```js
// src/feedbacks.js:14-29
		button_style: {
			type: 'advanced',
			name: 'Button colour from app',
			description: 'Mirrors the button colour set in VOG Beast',
			options: [BUTTON],
			callback: (fb) => {
				const s = b(fb)
				const rgb = s && s.loaded ? hexToRgb(s.color) : null
				if (!rgb) return {}
				const lum = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255
				return {
					bgcolor: combineRgb(rgb.r, rgb.g, rgb.b),
					color: lum > 0.6 ? combineRgb(0, 0, 0) : combineRgb(255, 255, 255),
				}
			},
		},
```

```js
// src/main.js:23
		this.setFeedbackDefinitions(getFeedbacks(this))
```

**Confirm by:** Open src/feedbacks.js:14-29. `button_style` has `type: 'advanced'` but no `affectedProperties` key, and its callback only returns `bgcolor` and `color`. In base 2.1.3, `dist/module-api/feedback.d.ts:147` declares `affectedProperties: Array<...> | undefined` with no `?`, so the key is required.

**Fix:** Add the properties the callback returns to the feedback definition.

```js
button_style: {
	type: 'advanced',
	name: 'Button colour from app',
	affectedProperties: ['bgcolor', 'color'],
	...
}
```

## ❓ Assumptions to Confirm

| # | Assumption | Based on | Affects |
| --- | --- | --- | --- |
| A1 | The base package's runtime JS doesn't add a default `affectedProperties`, so the warning and the long style override list come from Companion itself, as the rule describes. | A grep for `affectedProperties` in base 2.1.3 dist/*.js found nothing. Only the typings and the CHANGELOG mention it. | [H1](#h1-the-button-colour-from-app-feedback-doesnt-say-which-button-colours-it-changes) |
