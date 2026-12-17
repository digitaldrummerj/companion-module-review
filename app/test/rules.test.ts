import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchesGlob, parseRule, parseSettings, resolveRules, ruleForCheck } from '../src/engine/rules.ts'
import { inRange } from '../src/shared/versions.ts'

const rule = (front: string, body = '') => parseRule('rules/cat/012-name.md', `---\n${front}\n---\n${body}`)
const none = { rules: {}, dismissed: [] }
const target = {
	facts: { language: 'TS' as const, apiLevel: '2.1', baseVersion: '2.1.3', protocols: ['TCP'] },
	tag: 'v1.2.0',
	newModule: false,
}

test('version ranges', () => {
	assert.ok(inRange('2.1.3', '>=2.1'))
	assert.ok(!inRange('2.0.4', '>=2.1'))
	assert.ok(inRange('1.13.6', '1.x'))
	assert.ok(inRange('1.13.6', '>=1.12 <2'))
	assert.ok(!inRange('1.8.0', '>=1.12 <2'))
	assert.ok(inRange('2.0.4', '2.0'))
	assert.ok(!inRange('2.1.0', '2.0'))
	assert.ok(inRange('2.1', '>=2.1'))
	assert.ok(inRange('v0.9.2', '<1.0.0'))
	assert.ok(inRange('v1.0.0-beta.1', '<1.0.0'))
	assert.ok(!inRange('v1.0.0', '<1.0.0'))
	assert.throws(() => inRange('1.0.0', 'newest'))
})

test('a rule file is parsed into its settings and sections', () => {
	const r = rule('title: Stops everything\nseverity: high\ncheck: ai\ngroup: lifecycle\napplies: { api: ">=1.0" }', '## Bad\n\n```ts\n## not a heading\n```\n\n## Good\n\nfine\n')
	assert.deepEqual([r.number, r.id, r.file], ['012', 'cat/name', 'rules/cat/012-name.md'])
	assert.equal(r.severity, 'high')
	assert.equal(r.covers, 'changed')
	assert.match(r.sections.bad!, /## not a heading/)
	assert.equal(r.sections.good, 'fine')
})

test('mistakes in a rule file are reported with the file name', () => {
	assert.throws(() => rule('title: x\nseverity: huge\ncheck: ai\ngroup: a'), /rules\/cat\/012-name\.md: severity "huge"/)
	assert.throws(() => rule('title: x\nseverity: high\ncheck: ai'), /needs a group/)
	assert.throws(() => parseRule('rules/cat/name.md', ''), /rules\/cat\/name\.md: the file name needs a number/)
	assert.throws(() => rule('title: x\nseverity: high\ncheck: script'), /needs "from"/)
	assert.throws(() => rule('title: x\nseverity: high\ncheck: ai\ngroup: a\nseverty: high'), /unknown setting "severty"/)
	assert.throws(() => rule('title: x\nseverity: high\ncheck: ai\ngroup: a', '## Good stuff\n'), /unknown section/)
})

test('module settings win over the settings for every module', () => {
	const r = rule('title: x\nseverity: high\ncheck: ai\ngroup: a')
	const everywhere = parseSettings('rules:\n  cat/name: { severity: low, allow: [a] }', 'settings.yml')
	const forModule = parseSettings('rules:\n  cat/name: { severity: off, allow: [b], reason: "agreed" }', 'm.yml')
	const [onlyGlobal] = resolveRules([r], everywhere, none, target)
	assert.equal(onlyGlobal!.severity, 'low')
	assert.equal(onlyGlobal!.settingFrom, 'everywhere')
	const [both] = resolveRules([r], everywhere, forModule, target)
	assert.equal(both!.on, false)
	assert.equal(both!.offReason, 'agreed')
	assert.deepEqual(both!.setting!.allow, ['a', 'b'])
})

test('a rule that does not apply says why', () => {
	const r = rule('title: x\nseverity: high\ncheck: ai\ngroup: a\napplies: { api: "1.x" }')
	const [e] = resolveRules([r], none, none, target)
	assert.equal(e!.on, false)
	assert.match(e!.offReason!, /for API 1\.x; this module is on 2\.1\.3/)
})

test('a script result goes to the rule for its file first', () => {
	const general = { ...rule('title: g\nseverity: critical\ncheck: script\nfrom: CONFIG-DIFF'), id: 'a/general' }
	const github = {
		...rule('title: w\nseverity: high\ncheck: script\nfrom: { check: CONFIG-DIFF, files: ".github/**" }'),
		id: 'b/github',
	}
	assert.equal(ruleForCheck([general, github], 'CONFIG-DIFF', '.github/workflows/node.yaml')!.id, 'b/github')
	assert.equal(ruleForCheck([general, github], 'CONFIG-DIFF', '.gitignore')!.id, 'a/general')
	assert.equal(ruleForCheck([general, github], 'OTHER', 'x'), undefined)
})

test('globs', () => {
	assert.ok(matchesGlob('src/a/b.ts', 'src/**'))
	assert.ok(matchesGlob('b.ts', '**/*.ts'))
	assert.ok(!matchesGlob('src/a/b.ts', 'src/*'))
})
