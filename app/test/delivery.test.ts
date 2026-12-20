// Submits to a bare repository in a temporary folder. Nothing here can reach GitHub or the portal.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { blockingIds, commitAndPush, commitMessage, planSubmit, portalMessage, refreshDelivery } from '../src/engine/delivery.ts'
import type { PortalVersion } from '../src/engine/portal.ts'
import { writeReviewFile } from '../src/engine/reviewfile.ts'
import { ReviewStore } from '../src/engine/store.ts'
import { finding, review, sh, tempWorkspace, write } from './helpers.ts'

const portal =
	(status: string, over: Partial<PortalVersion> = {}) =>
	async (): Promise<PortalVersion[]> => [{ gitTag: 'v1.1.0', status, published: false, buildLogUrl: null, createdAt: '2026-12-09T00:00:00Z', ...over }]

function setUp() {
	const w = tempWorkspace()
	const remote = join(w.dir, 'remote.git')
	sh(w.dir, 'init', '-q', '--bare', '-b', 'main', remote)
	write(w.dir, { '.gitignore': '/.review-data/\n/remote.git/\n/rules/\n' })
	sh(w.dir, 'init', '-q', '-b', 'main')
	for (const [k, v] of [
		['user.name', 'Test'],
		['user.email', 'test@example.com'],
		['commit.gpgsign', 'false'],
	] as const)
		sh(w.dir, 'config', k, v)
	sh(w.dir, 'remote', 'add', 'origin', remote)
	sh(w.dir, 'add', '-A')
	sh(w.dir, 'commit', '-qm', 'start')
	sh(w.dir, 'push', '-q', 'origin', 'main')
	const store = new ReviewStore(w.paths.data)
	store.add(review())
	writeReviewFile(w.paths, store, review().id)
	return { ...w, remote, store }
}

test('submitting commits only this review and leaves other changes alone', async () => {
	const w = setUp()
	try {
		// Another review waits in the folder, and something else is already staged.
		writeFileSync(w.paths.tracker, `${readFileSync(w.paths.tracker, 'utf8')}| ⬜ | other-box | v2.0.0 | 2026-12-10 | [review](other-box/y.md) |\n`)
		write(w.dir, { 'reviews/other-box/y.md': 'draft\n', 'staged.txt': 'x\n' })
		sh(w.dir, 'add', 'staged.txt')

		const r = await commitAndPush(w.paths, w.store, review().id, portal('PENDING'))
		assert.equal(r.delivery!.pushError, undefined)
		assert.ok(r.delivery!.pushedAt)
		assert.deepEqual(sh(w.dir, 'show', '--name-only', '--format=%s', 'HEAD').trim().split('\n'), [
			'add: reviews/acme-box/review-acme-box-v1.1.0-20261210-100000.md. changes required (H1-H2)',
			'',
			'reviews/TRACKER.md',
			'reviews/acme-box/review-acme-box-v1.1.0-20261210-100000.md',
		])
		const pushed = sh(w.remote, 'show', 'main:reviews/TRACKER.md')
		assert.match(pushed, /\| ✅ \| acme-box/)
		assert.ok(!pushed.includes('other-box'), 'the other review is not sent')
		assert.equal(sh(w.dir, 'status', '--porcelain').trimEnd(), ' M reviews/TRACKER.md\nA  staged.txt\n?? reviews/other-box/')
		const local = readFileSync(w.paths.tracker, 'utf8')
		assert.match(local, /\| ✅ \| acme-box/)
		assert.match(local, /\| ⬜ \| other-box/)
	} finally {
		w.remove()
	}
})

test('submitting stops on another branch, behind GitHub, or when the portal is not waiting', async () => {
	const w = setUp()
	try {
		await assert.rejects(commitAndPush(w.paths, w.store, review().id, portal('APPROVED')), /portal shows this version as: APPROVED/)
		sh(w.dir, 'switch', '-qc', 'feature/x')
		await assert.rejects(commitAndPush(w.paths, w.store, review().id, portal('PENDING')), /You're on branch feature\/x/)
		sh(w.dir, 'switch', '-q', 'main')
		const other = join(w.dir, 'remote-copy')
		sh(w.dir, 'clone', '-q', w.remote, other)
		sh(other, 'commit', '-q', '--allow-empty', '-m', 'newer')
		sh(other, 'push', '-q', 'origin', 'main')
		await assert.rejects(commitAndPush(w.paths, w.store, review().id, portal('PENDING')), /1 newer commits/)
		assert.equal(sh(w.dir, 'log', '--oneline').trim().split('\n').length, 1, 'nothing was committed')
	} finally {
		w.remove()
	}
})

test('your own unpushed commits are mentioned before they go along', async () => {
	const w = setUp()
	try {
		sh(w.dir, 'commit', '-q', '--allow-empty', '-m', 'work in progress')
		const plan = await planSubmit(w.paths, w.store, review().id, portal('PENDING'))
		assert.ok(plan.checks.some((c) => !c.ok && !c.stops && c.text.includes('work in progress')))
	} finally {
		w.remove()
	}
})

test('the portal decides when a review counts as delivered', async () => {
	const w = setUp()
	try {
		await commitAndPush(w.paths, w.store, review().id, portal('PENDING'))
		await refreshDelivery(w.store, review().id, portal('PENDING'))
		assert.equal(w.store.need(review().id).delivery!.deliveredAt, undefined)
		await refreshDelivery(w.store, review().id, portal('APPROVED', { published: true }))
		const d = w.store.need(review().id).delivery!
		assert.ok(d.deliveredAt)
		assert.equal(d.build!.outcome, 'published')
	} finally {
		w.remove()
	}
})

test('commit and portal texts', () => {
	assert.equal(blockingIds(review({ findings: [finding('a', { severity: 'critical' }), finding('b'), finding('c')] })), 'C1, H1-H2')
	const fine = review({ findings: [finding('a', { severity: 'low' })] })
	assert.match(commitMessage(fine), /\. approved \(non-blocking findings only\)$/)
	assert.equal(portalMessage(fine, 'URL'), 'Approved. A few optional suggestions are here: URL')
	const clean = review({ findings: [finding('a', { severity: 'note' })] })
	assert.match(commitMessage(clean), /\. approved$/)
	assert.equal(portalMessage(clean, 'URL'), '')
	assert.match(portalMessage(review(), 'URL'), /^Here are the findings: URL\n\nPlease fix/)
	assert.match(portalMessage(review(), 'URL'), /AI generated and human reviewed\. There may be things the AI pointed out that do not make sense to implement or change\.$/)
	assert.ok(!portalMessage(review(), 'URL').includes('Slack'))
})
