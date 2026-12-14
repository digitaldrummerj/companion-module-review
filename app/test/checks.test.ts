import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { findingsFromHits, onlyTemplateGuardDiffers, refinePrettierignore, withoutLocalPaths } from '../src/engine/checks.ts'
import type { Hit } from '../src/engine/checks.ts'
import { loadRules, resolveRules } from '../src/engine/rules.ts'

const rulesDir = join(import.meta.dirname, '../../rules')
const none = { rules: {}, dismissed: [] }
const rules = resolveRules(loadRules(rulesDir), none, none)
const hit = (check: string, file: string, message = 'x', severity: Hit['severity'] = 'critical'): Hit => ({ check, file, message, severity })

test('missing files become one finding, GitHub files a separate medium one', () => {
	const { findings } = findingsFromHits([hit('FILE-MISSING', '.yarnrc.yml'), hit('FILE-MISSING', 'companion/HELP.md'), hit('FILE-MISSING', '.github/workflows/node.yaml', 'x', 'medium')], rules)
	assert.equal(findings.length, 2)
	const files = findings.find((f) => f.ruleId === 'template/required-files')!
	assert.equal(files.severity, 'critical')
	assert.match(files.whyItHappens, /`\.yarnrc\.yml`.*\n.*`companion\/HELP\.md`/)
	assert.equal(findings.find((f) => f.ruleId === 'template/github-files-missing')!.severity, 'medium')
})

test('the rule decides the severity unless it says varies', () => {
	const { findings } = findingsFromHits([hit('NODE-VERSION', 'package.json', 'x', 'high'), hit('LICENSE-DIFF', 'LICENSE', 'x', 'critical')], rules)
	assert.deepEqual(
		findings.map((f) => [f.ruleId, f.severity]),
		[
			['template/node-version', 'high'],
			['template/license', 'high'],
		],
	)
})

test('a rule that is off reports nothing, and unknown results are not lost', () => {
	const off = resolveRules(loadRules(rulesDir), none, { rules: { 'template/license': { severity: 'off' } }, dismissed: [] })
	const r = findingsFromHits([hit('LICENSE-DIFF', 'LICENSE'), hit('SOMETHING-NEW', 'a')], off)
	assert.equal(r.findings.length, 0)
	assert.equal(r.off.length, 1)
	assert.equal(r.unknown.length, 1)
})

test('.prettierignore: build output is fine, hand-written code and missing lines are not', () => {
	const h = hit('CONFIG-DIFF', '.prettierignore')
	const template = 'package.json\n/LICENSE.md\n'
	const tracked = ['src/main.ts', 'LICENSE', 'package.json']
	assert.equal(refinePrettierignore(h, `${template}pkg\ndist/\n# note\n`, template, tracked, []), undefined)
	assert.match(refinePrettierignore(h, `${template}src/main.ts\n`, template, tracked, [])!.message, /hide files.*src\/main\.ts/)
	assert.match(refinePrettierignore(h, 'package.json\n/LICENSE\n', template, tracked, [])!.message, /Missing lines.*\/LICENSE\.md/)
	assert.equal(refinePrettierignore(h, 'package.json\n/LICENSE\n', template, tracked, ['/LICENSE', '/LICENSE.md']), undefined)
	// Allowing one line doesn't hide a second problem.
	assert.match(refinePrettierignore(h, '/LICENSE\n', template, tracked, ['/LICENSE', '/LICENSE.md'])!.message, /`package\.json`/)
})

const workflow = readFileSync(join(import.meta.dirname, 'fixtures/node.yaml'), 'utf8')

test('a workflow without the template-repository parts is accepted', () => {
	const withoutStep = workflow.replace(/ {6}- name: Prepare Environment \(For template repository\)[\s\S]*?CI: false\n/, '')
	assert.notEqual(withoutStep, workflow)
	assert.ok(onlyTemplateGuardDiffers(withoutStep, workflow))
})

test('any other workflow change is still a difference', () => {
	assert.ok(!onlyTemplateGuardDiffers(workflow.replace('yarn lint', 'yarn lint || true'), workflow))
	const guard = "jobs:\n  check:\n    if: ${{ !contains(github.repository, 'companion-module-template-') }}\n    uses: a\n"
	assert.ok(onlyTemplateGuardDiffers(guard.replace(/ {4}if.*\n/, ''), guard))
	assert.ok(!onlyTemplateGuardDiffers(guard.replace("') }}", "') && !github.event.repository.private }}"), guard))
})

test('build output loses the local folders', () => {
	assert.equal(withoutLocalPaths('/home/me/w/mod/src/a.ts and /home/me/.yarn', '/home/me/w/mod', '/home/me'), './src/a.ts and ~/.yarn')
})
