import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { addDismissal, addFinding, confirmFinding, dropFinding, moveFinding, patchFinding, resetFinding, restoreFinding, setRule } from '../src/engine/edits.ts'
import { findingIds } from '../src/engine/markdown.ts'
import { discardReview, reviewPath, writeReviewFile } from '../src/engine/reviewfile.ts'
import { loadSettings } from '../src/engine/rules.ts'
import { ReviewStore } from '../src/engine/store.ts'
import { review, sh, tempWorkspace } from './helpers.ts'

test('editing keeps the first version, and going back to it clears the mark', () => {
	const r = review()
	patchFinding(r, 'a', { title: '  New\n title ' })
	assert.equal(r.findings[0]!.title, 'New title')
	patchFinding(r, 'a', { severity: 'low' })
	assert.equal(r.findings.find((f) => f.uid === 'a')!.original!.severity, 'high')
	assert.deepEqual([...findingIds(r.findings)].sort(), [
		['a', 'L2'],
		['b', 'H1'],
		['c', 'L1'],
	])
	resetFinding(r, 'a')
	const a = r.findings.find((f) => f.uid === 'a')!
	assert.deepEqual([a.title, a.severity, a.original], ['Title a', 'high', undefined])
	assert.throws(() => patchFinding(r, 'a', { title: ' ' }), /needs a title/)
})

test('dropping, restoring, confirming, ordering and adding', () => {
	const r = review()
	dropFinding(r, 'a', 'not true')
	assert.deepEqual([...findingIds(r.findings).values()], ['H1', 'L1'])
	restoreFinding(r, 'a')
	moveFinding(r, 'b', -1)
	assert.equal(findingIds(r.findings).get('b'), 'H1')
	r.findings[0]!.verification = 'uncertain'
	confirmFinding(r, r.findings[0]!.uid)
	assert.equal(r.findings[0]!.verification, 'verified')
	const uid = addFinding(r, 'medium')
	patchFinding(r, uid, { title: 'Mine' })
	assert.equal(r.findings.at(-1)!.original, undefined, 'nothing to go back to for an own finding')
})

test('an edit is on disk right away: file, tracker and a restarted app agree', () => {
	const w = tempWorkspace()
	try {
		const store = new ReviewStore(w.paths.data)
		store.add(review())
		writeReviewFile(w.paths, store, review().id)
		store.update(review().id, (r) => patchFinding(r, 'a', { whatGoesWrong: 'Edited text' }))
		writeReviewFile(w.paths, store, review().id)
		assert.match(readFileSync(reviewPath(w.paths, review()), 'utf8'), /Edited text/)
		const again = new ReviewStore(w.paths.data)
		assert.equal(again.need(review().id).findings[0]!.whatGoesWrong, 'Edited text')
		assert.equal(readFileSync(w.paths.tracker, 'utf8').match(/acme-box \|/g)!.length, 1, 'one row, also after several edits')
	} finally {
		w.remove()
	}
})

test('a file changed outside the app is not overwritten', () => {
	const w = tempWorkspace()
	try {
		const store = new ReviewStore(w.paths.data)
		store.add(review())
		writeReviewFile(w.paths, store, review().id)
		const file = reviewPath(w.paths, review())
		writeFileSync(file, 'my own text\n')
		store.update(review().id, (r) => dropFinding(r, 'a', ''))
		assert.equal(writeReviewFile(w.paths, store, review().id).changedOutside, true)
		assert.equal(readFileSync(file, 'utf8'), 'my own text\n')
		assert.equal(writeReviewFile(w.paths, store, review().id, true).changedOutside, false)
		assert.match(readFileSync(file, 'utf8'), /Title b/)
	} finally {
		w.remove()
	}
})

test('discarding removes a file that was never committed, and keeps a committed one', async () => {
	const w = tempWorkspace()
	try {
		sh(w.dir, 'init', '-q', '-b', 'main')
		const before = readFileSync(w.paths.tracker, 'utf8')
		const store = new ReviewStore(w.paths.data)
		store.add(review())
		writeReviewFile(w.paths, store, review().id)
		await discardReview(w.paths, store, review().id)
		assert.equal(store.all().length, 0)
		assert.equal(readFileSync(w.paths.tracker, 'utf8'), before)
		assert.throws(() => readFileSync(reviewPath(w.paths, review())))

		store.add(review())
		writeReviewFile(w.paths, store, review().id)
		sh(w.dir, 'add', 'reviews')
		await discardReview(w.paths, store, review().id)
		assert.ok(readFileSync(reviewPath(w.paths, review())))
	} finally {
		w.remove()
	}
})

test('rule settings written by the page keep comments and can be read again', () => {
	const w = tempWorkspace()
	try {
		setRule(w.paths.rules, null, 'behaviour/types-tell-the-truth', { severity: 'off', reason: 'Too noisy' })
		const text = readFileSync(join(w.paths.rules, 'settings.yml'), 'utf8')
		assert.match(text, /^# Changes to the rules for every module/)
		assert.deepEqual(loadSettings(w.paths.rules).rules, { 'behaviour/types-tell-the-truth': { severity: 'off', reason: 'Too noisy' } })
		setRule(w.paths.rules, null, 'behaviour/types-tell-the-truth', {})
		assert.deepEqual(loadSettings(w.paths.rules).rules, {})

		addDismissal(w.paths.rules, 'acme-box', { rule: 'open/unlisted', about: 'Odd: "thing"', date: '2026-12-14' })
		setRule(w.paths.rules, 'acme-box', 'template/license', { severity: 'low' })
		addDismissal(w.paths.rules, 'acme-box', { rule: 'open/unlisted', about: 'Second' })
		const s = loadSettings(w.paths.rules, 'acme-box')
		assert.deepEqual(
			s.dismissed.map((d) => d.about),
			['Odd: "thing"', 'Second'],
		)
		assert.equal(s.rules['template/license']!.severity, 'low')
	} finally {
		w.remove()
	}
})
