import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildGroups } from '../src/engine/threads.ts'
import { fileNameFor, parseFileName, parseTracker, withRow } from '../src/engine/tracker.ts'
import { OLD_TEMPLATE } from '../src/shared/types.ts'
import { review } from './helpers.ts'

const entry = (module: string, tag: string, day: string) => ({ module, tag, submittedAt: `2026-12-${day}T00:00:00.000Z`, newModule: false })
const file = (module: string, tag: string, day: string) => parseFileName(module, `review-${module}-${tag}-202612${day}-120000.md`)!
const row = (module: string, tag: string, day: string, sent: boolean) => ({ sent, module, tag, date: `2026-12-${day}`, file: file(module, tag, day).path })
const states = (input: Partial<Parameters<typeof buildGroups>[0]>) =>
	Object.fromEntries(
		buildGroups({ queue: { fetchedAt: '', entries: [] }, tracker: [], files: [], reviews: [], verdictOf: () => null, ...input }).flatMap((g) =>
			g.threads.map((t) => [`${t.module} ${t.tag}`, t.state]),
		),
	)

test('settled means sent and no longer in the queue', () => {
	assert.deepEqual(
		states({
			queue: { fetchedAt: '', entries: [entry('new', 'v1.0.0', '01'), entry('waiting', 'v1.0.0', '02'), entry('sent', 'v1.0.0', '02'), entry('again', 'v1.0.0', '09')] },
			tracker: [row('waiting', 'v1.0.0', '05', false), row('sent', 'v1.0.0', '05', true), row('again', 'v1.0.0', '05', true), row('done', 'v1.0.0', '05', true), row('gone', 'v1.0.0', '05', false)],
			files: ['waiting', 'sent', 'again', 'done', 'gone'].map((m) => file(m, 'v1.0.0', '05')),
		}),
		{
			'new v1.0.0': 'to-review',
			'waiting v1.0.0': 'editing',
			'sent v1.0.0': 'sent',
			'again v1.0.0': 'resubmitted',
			'done v1.0.0': 'settled',
			'gone v1.0.0': 'left-queue',
		},
	)
})

test('a module that somebody else reviews is out of the way, and an old review says how it ended', () => {
	const groups = buildGroups({
		queue: { fetchedAt: '', entries: [entry('free', 'v1.0.0', '02'), entry('taken', 'v1.0.0', '01'), entry('acme-box', 'v1.1.0', '03')] },
		tracker: [row('old', 'v1.0.0', '03', true)],
		files: [],
		reviews: [review()],
		verdictOf: () => null,
		outcomeOf: () => 'approved',
		takenBy: (m) => (m === 'free' ? null : 'jdoe'),
	})
	const thread = (m: string) => groups.find((g) => g.module === m)!.threads[0]!
	assert.deepEqual([thread('taken').state, thread('free').state, thread('acme-box').state], ['taken', 'to-review', 'editing'], 'your own review stays')
	assert.equal(groups.find((g) => g.module === 'taken')!.waitingSince, null)
	assert.deepEqual([thread('old').state, thread('old').verdict], ['settled', 'approved'])
	assert.equal(thread('taken').verdict, null)
})

test('a review that met an old template is told apart from other failures', () => {
	const failed = (module: string, step: string, message: string) => review({ id: module, module, runStatus: 'failed', steps: [{ id: step, label: step, status: 'failed', message }] })
	const groups = buildGroups({
		queue: undefined,
		tracker: [],
		files: [],
		reviews: [failed('old', 'template', `${OLD_TEMPLATE}, so the comparison would be wrong.`), failed('other', 'template', "The template check didn't run"), failed('assign', 'assign', 'No browser')],
		verdictOf: () => null,
	})
	assert.deepEqual(Object.fromEntries(groups.map((g) => [g.module, [g.threads[0]!.oldTemplate, g.threads[0]!.notAssigned]])), { old: [true, false], other: [false, false], assign: [false, true] })
})

test('the state of a run wins, and the order follows the queue', () => {
	const groups = buildGroups({
		queue: { fetchedAt: '', entries: [entry('acme-box', 'v1.1.0', '08'), entry('first', 'v1.0.0', '01')] },
		tracker: [row('old', 'v1.0.0', '03', true)],
		files: [],
		reviews: [review({ runStatus: 'running' })],
		verdictOf: () => null,
	})
	assert.deepEqual(
		groups.map((g) => g.module),
		['first', 'acme-box', 'old'],
	)
	assert.equal(groups[1]!.threads[0]!.state, 'running')
})

test('a resubmitted version that was reviewed again shows the new review', () => {
	assert.deepEqual(
		states({
			queue: { fetchedAt: '', entries: [entry('acme-box', 'v1.1.0', '08')] },
			tracker: [row('acme-box', 'v1.1.0', '05', true)],
			files: [file('acme-box', 'v1.1.0', '05')],
			reviews: [review()],
		}),
		{ 'acme-box v1.1.0': 'editing' },
	)
})

test('file names and tracker rows', () => {
	assert.equal(fileNameFor('acme-box', 'v1.0.0-beta.2', '2026-12-14T20:01:02.345Z'), 'review-acme-box-v1.0.0-beta.2-20261214-200102.md')
	assert.equal(parseFileName('acme', 'review-acme-v1.0.0-beta.2-20261214-200102.md')!.tag, 'v1.0.0-beta.2')
	assert.equal(parseFileName('acme', 'review-acme-v1.0.3-2026-04-02-200846.md')!.at, '2026-04-02T20:08:46.000Z')
	const text =
		'| Feedback Submitted | Module | Version | Review Date | Review File |\n|:--:|--|--|--|--|\n| ⬜ | a | v1 | 2026-01-01 | [review](a/x.md) |\n| ✅ | b | v1 | 2026-01-01 | published by hand |\n'
	assert.deepEqual(
		parseTracker(text).map((r) => [r.module, r.sent, r.file]),
		[
			['a', false, 'a/x.md'],
			['b', true, null],
		],
	)
	const next = withRow(text, { sent: true, module: 'a', tag: 'v1', date: '2026-01-01', file: 'a/x.md' })
	assert.equal(next, text.replace('⬜', '✅'))
})

test("an answer seen on the portal's page settles the version, also while the portal's list still shows it waiting", () => {
	const pushed = { commit: 'c', pushedAt: '2026-12-10T12:00:00.000Z', portalStatus: 'PENDING' }
	const input = (delivery: object, submitted = '09') => ({ queue: { fetchedAt: '', entries: [entry('acme-box', 'v1.1.0', submitted)] }, reviews: [review({ delivery })] })
	assert.equal(states(input(pushed))['acme-box v1.1.0'], 'sent')
	assert.equal(states(input({ ...pushed, portalStatus: 'REJECTED', deliveredAt: '2026-12-10T12:05:00.000Z' }))['acme-box v1.1.0'], 'settled')
	assert.equal(states(input({ ...pushed, portalStatus: 'REJECTED', deliveredAt: '2026-12-10T12:05:00.000Z' }, '11'))['acme-box v1.1.0'], 'resubmitted', 'submitted again after the review')
})
