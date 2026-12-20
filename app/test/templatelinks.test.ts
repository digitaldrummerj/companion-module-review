import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { githubAddress, templateSource, withTemplateSources } from '../src/engine/templates.ts'
import { lintReview, renderReview } from '../src/engine/markdown.ts'
import { describeTemplateLinks, templateLinks } from '../src/shared/templatelinks.ts'
import type { Finding, ModuleFacts } from '../src/shared/types.ts'
import { finding, review, sh, write } from './helpers.ts'

const V1 = '9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1'
const MAIN = 'b739c3e0000000000000000000000000000000aa'
const JS = 'https://github.com/bitfocus/companion-module-template-js'
const facts = (yarnrc = true): ModuleFacts =>
	({
		template: {
			name: 'companion-module-template-js-v1',
			sha: '9e222b4',
			date: '2026-03-26',
			pinned: true,
			dir: '/x/companion-module-template-js-v1',
			source: { repo: JS, commit: V1, files: ['package.json', 'tsconfig.json', '.prettierignore', 'src/main.js', 'src/feedbacks.js', '.yarnrc.yml', '.github/workflows/node.yaml'] },
		},
		yarnrcTemplate: { name: 'companion-module-template-js', sha: 'b739c3e', date: '2026-12-16', ...(yarnrc ? { source: { repo: JS, commit: MAIN, files: ['.yarnrc.yml'] } } : {}) },
	}) as ModuleFacts
const script = (check: string, file: string, over: Partial<Finding> = {}) =>
	finding('s', { ruleId: 'template/required-files', source: { kind: 'script', detail: check }, locations: [{ file }], howToFix: 'Copy the missing files from the template.', ...over })
const urls = (f: Finding, x = facts()) => templateLinks(f, x).map((l) => l.url)

test('a scripted template finding links its file at the commit the review compared against', () => {
	assert.deepEqual(urls(script('FILE-MISSING', '.github/workflows/node.yaml')), [`${JS}/blob/${V1}/.github/workflows/node.yaml`])
	assert.deepEqual(urls(script('PKG-SCRIPT', 'package.json', { ruleId: 'package/scripts' })), [`${JS}/blob/${V1}/package.json`])
	const prettierignore = script('CONFIG-DIFF', '.prettierignore', { ruleId: 'template/prettierignore', whyItHappens: 'Lines that hide `package.json` and `src/main.js`' })
	assert.deepEqual(urls(prettierignore), [`${JS}/blob/${V1}/.prettierignore`], 'its own file, not the ones its text names')
	assert.deepEqual(
		urls({ ...prettierignore, locations: [{ file: 'main.js' }] }),
		[`${JS}/blob/${V1}/package.json`, `${JS}/blob/${V1}/src/main.js`],
		'its own file is not in the template: the ones its text names',
	)
})

test('.yarnrc.yml links the template it was compared with, never the old copy of a pinned template', () => {
	assert.deepEqual(urls(script('FILE-MISSING', '.yarnrc.yml')), [`${JS}/blob/${MAIN}/.yarnrc.yml`])
	assert.deepEqual(urls(script('FILE-MISSING', '.yarnrc.yml'), facts(false)), [])
})

test("a file that isn't in the template gets the whole template", () => {
	assert.deepEqual(urls(script('SRC-AT-ROOT', 'main.js', { ruleId: 'template/source-in-src', howToFix: 'Move the code to src/.' })), [`${JS}/tree/${V1}`])
})

test("Claude's findings link only what they name, and only when they talk about the template", () => {
	const ai = (over: Partial<Finding>) => finding('a', { locations: [{ file: 'src/main.js', line: 3 }], ...over })
	assert.deepEqual(urls(ai({ howToFix: 'Add `src/feedbacks.js` as in the template.' })), [`${JS}/blob/${V1}/src/feedbacks.js`])
	assert.deepEqual(urls(ai({ howToFix: 'Clear the timer in `destroy()`.' })), [], 'a lifecycle bug in src/main.js is not about the template')
	assert.deepEqual(urls(ai({ howToFix: 'Use a template literal in `src/main.js`.' })), [])
	assert.deepEqual(urls(ai({ ruleId: 'template/module-layout', howToFix: "Use the template's CommonJS style." })), [`${JS}/blob/${V1}/src/main.js`])
	assert.deepEqual(urls(ai({ howToFix: 'Write it the way the template does.' })), [`${JS}/tree/${V1}`])
})

test('build results and reviews without a known template get no links', () => {
	assert.deepEqual(urls(script('LINT', 'package.json', { ruleId: 'build/lint', howToFix: 'Run `yarn lint` and fix what it reports.' })), [])
	assert.deepEqual(urls(script('FILE-MISSING', 'package.json'), { ...facts(), template: { ...facts().template!, source: undefined } }), [])
})

test('the review file names the template file, the template and its commit', () => {
	const r = review({
		facts: facts(),
		findings: [
			script('FILE-MISSING', 'package.json'),
			finding('n', { severity: 'note', title: '`tsconfig.json` differs from the template', ruleId: 'template/tsconfig', source: { kind: 'script', detail: 'CONFIG-DIFF' }, locations: [] }),
		],
	})
	const md = renderReview(r)
	assert.ok(md.includes(`- **Template:** [\`package.json\`](${JS}/blob/${V1}/package.json) in \`companion-module-template-js\` at \`9e222b4\``), md)
	assert.ok(md.includes(`[\`companion-module-template-js-v1\` @ \`9e222b4\`](${JS}/tree/${V1})`), 'the template row links the commit')
	assert.ok(md.includes(`- \`tsconfig.json\` differs from the template. Template: [\`tsconfig.json\`](${JS}/blob/${V1}/tsconfig.json) in \`companion-module-template-js\` at \`9e222b4\`.`), md)
	assert.deepEqual(lintReview(md), [])
	assert.equal(
		describeTemplateLinks(templateLinks(script('X', '.yarnrc.yml', { locations: [{ file: '.yarnrc.yml' }, { file: 'package.json' }] }), facts())).split('; ').length,
		2,
		'one group per commit',
	)
})

test('the GitHub address of a pinned clone is found through the clone it was made from', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'templates-'))
	try {
		const main = join(dir, 'companion-module-template-ts')
		const pinned = join(dir, 'companion-module-template-ts-v1')
		write(main, { 'package.json': '{}', '.github/workflows/node.yaml': 'x' })
		sh(dir, 'init', '-q', main)
		sh(main, 'add', '.')
		sh(main, 'commit', '-qm', 'one')
		sh(main, 'remote', 'add', 'origin', 'git@github.com:bitfocus/companion-module-template-ts.git')
		sh(dir, 'clone', '-q', main, pinned)
		assert.equal(await githubAddress(pinned), 'https://github.com/bitfocus/companion-module-template-ts')

		const commit = sh(pinned, 'rev-parse', 'HEAD').trim()
		const found = await templateSource(pinned, commit.slice(0, 7))
		assert.deepEqual(found, { repo: 'https://github.com/bitfocus/companion-module-template-ts', commit, files: ['.github/workflows/node.yaml', 'package.json'] })

		sh(main, 'remote', 'set-url', 'origin', 'https://example.com/someone/fork.git')
		const t = { name: 'companion-module-template-ts-v1', sha: commit.slice(0, 7), date: 'd', pinned: true, dir: pinned }
		const without = await withTemplateSources({ template: t })
		assert.equal(without.template!.source, undefined, 'the review goes on without links')
		assert.match(without.warnings.join(), /Findings have no links to the template: companion-module-template-ts-v1 has no GitHub address/)
	} finally {
		rmSync(dir, { recursive: true, force: true })
	}
})
