// Checks the real rule files, so a mistake in one shows up here and not in the middle of a review.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { loadGroups, loadRules, loadSettings } from '../src/engine/rules.ts'
import type { Rule } from '../src/shared/types.ts'

const rulesDir = join(import.meta.dirname, '../../rules')
const rules = loadRules(rulesDir)

test('every rule is documented', () => {
	for (const r of rules) {
		assert.ok(r.sections.whatGoesWrong, `${r.file} needs "## What goes wrong"`)
		assert.ok(r.sections.good, `${r.file} needs "## Good"`)
		if (r.check !== 'ai') continue
		assert.ok(r.sections.bad || r.sections.notAFinding || r.sections.howToCheck, `${r.file} needs an example or guidance for the AI`)
	}
})

test('every rule has a number and a name of its own', () => {
	const next = Math.max(...rules.map((r) => Number(r.number))) + 1
	for (const [what, of] of [
		['number', (r) => r.number],
		['name', (r) => r.id],
	] as [string, (r: Rule) => string][]) {
		for (const same of Object.values(Object.groupBy(rules, of))) assert.equal(same!.length, 1, `${same!.map((r) => r.file).join(' and ')} have the same ${what}. The next free number is ${next}`)
	}
})

test('script rules have a headline, AI rules a known group', () => {
	const groups = new Set(loadGroups(rulesDir).map((g) => g.id))
	for (const r of rules) {
		if (r.check === 'script') assert.ok(r.headline, `${r.file} needs a headline`)
		else assert.ok(groups.has(r.group!), `${r.file}: unknown group ${r.group}`)
	}
})

test('every result of the check scripts has a rule', () => {
	const scripts = ['validate-template.ps1', 'api-scan.ps1'].map((f) => readFileSync(join(import.meta.dirname, '../scripts/pwsh', f), 'utf8')).join('\n')
	const reported = new Set([...scripts.matchAll(/(?:Add-Finding|Add-Hint|Id = ) ?'([A-Z0-9.-]+)'/g)].map((m) => m[1]!))
	const known = new Set(rules.flatMap((r) => r.from.map((f) => f.check)))
	// About the reviewer's own setup, or accepted differences: never part of a review.
	const ignored = ['TEMPLATE-STALE', 'TEMPLATE-UNVERIFIED', 'TEMPLATE-COVERAGE', 'TSCONFIG-DEV-SCOPE', 'ESLINT-TEST-SCOPE', 'ESLINT-EXTENDS']
	assert.deepEqual(
		[...reported].filter((id) => !known.has(id) && !ignored.includes(id)),
		[],
	)
})

test('settings files name rules that exist', () => {
	const ids = new Set(rules.map((r) => r.id))
	const modules = readdirSync(join(rulesDir, 'modules')).map((f) => f.replace(/\.yml$/, ''))
	for (const module of [null, ...modules]) {
		const s = loadSettings(rulesDir, module)
		for (const id of [...Object.keys(s.rules), ...s.dismissed.map((d) => d.rule)]) assert.ok(ids.has(id), `${module ?? 'settings.yml'}: no rule "${id}"`)
	}
})
