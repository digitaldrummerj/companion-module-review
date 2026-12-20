import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { anchor, findingIds, lintReview, parseReview, renderReview, splitBody } from '../src/engine/markdown.ts'
import type { Finding, ModuleFacts, Review } from '../src/shared/types.ts'

const finding = (over: Partial<Finding>): Finding => ({
	uid: over.title ?? 'x',
	ruleId: 'lifecycle/destroy-stops-everything',
	severity: 'high',
	title: 'Deleted connections keep polling',
	whatGoesWrong: 'The device keeps getting requests.',
	whyItHappens: 'The timer is never cleared.',
	howToFix: 'Clear it:\n```ts\nclearInterval(this.poll)\n```\nThen close the socket.',
	confirmBy: 'open `src/main.ts:12`.',
	locations: [{ file: 'src/main.ts', line: 12, endLine: 14 }],
	evidence: [{ file: 'src/main.ts', line: 12, endLine: 14, code: 'async destroy() {\n\tthis.socket?.destroy()\n}' }],
	source: { kind: 'ai', detail: 'lifecycle' },
	verification: 'verified',
	status: 'open',
	...over,
})
const review = (findings: Finding[], over: Partial<Review> = {}): Review => ({
	id: 'm',
	module: 'acme-box',
	tag: 'v1.1.0',
	previousTag: 'v1.0.0',
	newModule: false,
	scope: 'tag',
	createdAt: '2026-12-14T20:00:00.000Z',
	updatedAt: '2026-12-14T20:00:00.000Z',
	runStatus: 'finished',
	steps: [],
	warnings: [],
	findings,
	assumptions: [],
	fileName: 'review-acme-box-v1.1.0-20261214-200000.md',
	lint: [],
	...over,
})

test('a review has the sections in order and passes the lint rules', () => {
	const r = review(
		[
			finding({ title: 'Minor thing', severity: 'low' }),
			finding({ title: 'Old `clearIdleTimer()` call — gone', severity: 'critical', classification: 'regression' }),
			finding({ title: 'dropped one', status: 'dropped' }),
			finding({ title: '`tsconfig.json` differs', severity: 'note', source: { kind: 'script' } }),
			finding({ title: '**Commit messages:** please use English', severity: 'note', noteAtTop: true, source: { kind: 'script' } }),
		],
		{ assumptions: [{ uid: 'a', text: 'Companion | does x', basedOn: 'nothing', findings: ['Minor thing'] }] },
	)
	const md = renderReview(r)
	assert.deepEqual(lintReview(md), [])
	assert.match(md, /## Verdict: ❌ Changes Required/)
	assert.ok(!md.includes('dropped one'))
	assert.deepEqual(
		[...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]),
		['Verdict: ❌ Changes Required', '❓ Assumptions', '📋 Issues', '🔴 Critical', '🟢 Low', '📝 Additional Notes', '❓ Assumptions to Confirm'],
	)
	assert.match(md, /- \[ \] \[C1: Old `clearIdleTimer\(\)` call — gone\]\(#c1-old-clearidletimer-call--gone\)/)
	assert.match(md, /\[lifecycle\/destroy-stops-everything\]\(\.\.\/\.\.\/rules\/lifecycle\/destroy-stops-everything\.md\) — verified/)
	assert.match(md, /Companion \\\| does x/)
})

test('without blocking findings the review is approved, and assumptions go when nothing needs them', () => {
	const md = renderReview(review([finding({ severity: 'medium', status: 'dropped', title: 'a' })], { assumptions: [{ uid: 'a', text: 'x', basedOn: 'y', findings: ['a'] }] }))
	assert.match(md, /## Verdict: ✅ Approved/)
	assert.ok(!md.includes('Assumptions'))
})

test('ids follow the order within a severity', () => {
	const ids = findingIds([finding({ title: 'a' }), finding({ title: 'b', severity: 'critical' }), finding({ title: 'c' }), finding({ title: 'd', severity: 'next' })])
	assert.deepEqual(
		[...ids],
		[
			['b', 'C1'],
			['a', 'H1'],
			['c', 'H2'],
			['d', 'NR1'],
		],
	)
})

test('anchors match GitHub', () => {
	assert.equal(anchor('❓ Assumptions to Confirm'), '-assumptions-to-confirm')
	assert.equal(anchor("M3: `@companion-module/base` version doesn't satisfy"), 'm3-companion-modulebase-version-doesnt-satisfy')
})

const reviews = join(import.meta.dirname, '../../reviews')
const recent = readdirSync(reviews, { withFileTypes: true })
	.filter((d) => d.isDirectory())
	.flatMap((d) => readdirSync(join(reviews, d.name)).map((f) => join(reviews, d.name, f)))
	.filter((f) => (/-(\d{8})-\d{6}\.md$/.exec(f)?.[1] ?? '0') >= '20261101')

test('recent reviews can be opened, and dropping a finding renumbers the links to the others', () => {
	assert.ok(recent.length > 50)
	let unreadable = 0
	for (const file of recent) {
		const text = readFileSync(file, 'utf8')
		const p = parseReview(text)
		if (p.problems.length > 0) {
			unreadable++
			continue
		}
		assert.deepEqual([...findingIds(p.findings).values()].sort(), [...text.matchAll(/^### ((?:NR|C|H|M|L|N)\d+): /gm)].map((m) => m[1]).sort(), file)
		const back = renderReview(review(p.findings, { imported: { title: p.title, meta: p.meta, extraSections: p.extraSections }, assumptions: p.assumptions }))
		assert.equal(/Verdict: ✅/.test(back), /Verdict: ✅/.test(text), file)
		const anchors = new Set([...back.matchAll(/^#+ (.+)$/gm)].map((m) => anchor(m[1]!)))
		for (const m of back.matchAll(/\]\(#([^)]+)\)/g)) assert.ok(anchors.has(m[1]!), `${file}: broken link #${m[1]}`)
	}
	assert.ok(unreadable / recent.length < 0.05, `${unreadable} of ${recent.length} can't be opened`)
})

test('the parts of an older finding', () => {
	const p = splitBody(
		'- **Source:** 🤖 validate-template (CONFIG-DIFF)\n- **File:** [`src/a.ts:1-2`](x)\n\n**What goes wrong:** A breaks.\n\nMore.\n\n**Why it happens:** Because.\n\n**Fix:** do it\n\n```ts\nx\n```',
	)
	assert.equal(p.whatGoesWrong, 'A breaks.\n\nMore.')
	assert.equal(p.whyItHappens, 'Because.')
	assert.match(p.howToFix, /^do it\n\n```ts\nx\n```$/)
	assert.deepEqual([p.scripted, p.files], [true, ['src/a.ts']])
})

test("a missing file isn't linked to the module's repository, where it doesn't exist", () => {
	const facts = { sourceLinkBase: 'https://github.com/acme/box/blob/abc' } as ModuleFacts
	const md = renderReview(
		review(
			[
				finding({ title: 'Missing', source: { kind: 'script', detail: 'FILE-MISSING' }, locations: [{ file: '.gitattributes' }] }),
				finding({ title: 'Differs', source: { kind: 'script', detail: 'CONFIG-DIFF' }, locations: [{ file: '.prettierignore' }] }),
			],
			{ facts },
		),
	)
	assert.match(md, /- \*\*File:\*\* `\.gitattributes`\n/)
	assert.match(md, /- \*\*File:\*\* \[`\.prettierignore`\]\(https:\/\/github\.com\/acme\/box\/blob\/abc\/\.prettierignore\)/)
})
