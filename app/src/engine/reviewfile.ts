// Keeps reviews/<module>/<file>.md and the tracker row in step with the review on the page.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Review } from '../shared/types.ts'
import { run } from './command.ts'
import { lintReview, parseReview, renderReview } from './markdown.ts'
import { writeFileSafely } from './store.ts'
import type { ReviewStore } from './store.ts'
import { changeTracker, withRow, withoutRow } from './tracker.ts'
import type { Paths } from './workspace.ts'

export const hash = (text: string): string => createHash('sha256').update(text).digest('hex')
export const reviewPath = (paths: Paths, review: Pick<Review, 'module' | 'fileName'>): string => join(paths.reviews, review.module, review.fileName)

const isWritten = (r: Review) => r.runStatus === 'finished' || r.runStatus === 'imported'

/**
 * Writes the file after the run and after every edit. A file that someone changed outside the app
 * is left alone and marked, until the reviewer decides which version counts.
 */
export function writeReviewFile(paths: Paths, store: ReviewStore, id: string, overwrite = false): Review {
	const review = store.need(id)
	if (!isWritten(review)) return review
	const file = reviewPath(paths, review)
	const text = renderReview(review, paths.rules)
	const lint = lintReview(text)
	const onDisk = existsSync(file) ? readFileSync(file, 'utf8') : undefined
	if (!overwrite && onDisk !== undefined && onDisk !== text && hash(onDisk) !== review.writtenHash) {
		return store.update(id, (r) => {
			r.changedOutside = true
			r.lint = lint
		})
	}
	mkdirSync(dirname(file), { recursive: true })
	if (onDisk !== text) writeFileSafely(file, text)
	changeTracker(paths.tracker, (t) =>
		withRow(t, {
			sent: !!(review.delivery?.commit || review.delivery?.settledByHand),
			module: review.module,
			tag: review.tag,
			date: review.createdAt.slice(0, 10),
			file: `${review.module}/${review.fileName}`,
		}),
	)
	const writtenHash = hash(text)
	if (review.writtenHash === writtenHash && !review.changedOutside && JSON.stringify(review.lint) === JSON.stringify(lint)) return review
	return store.update(id, (r) => {
		r.writtenHash = writtenHash
		r.changedOutside = false
		r.lint = lint
	})
}

/** Takes over the findings from the file, when it was edited outside the app. */
export function loadReviewFile(paths: Paths, store: ReviewStore, id: string): Review {
	const review = store.need(id)
	const text = readFileSync(reviewPath(paths, review), 'utf8')
	const parsed = parseReview(text)
	if (parsed.problems.length > 0) throw new Error(`The file can't be read completely: ${parsed.problems.join('; ')}`)
	store.update(id, (r) => {
		r.findings = [...parsed.findings, ...r.findings.filter((f) => f.status === 'dropped')]
		r.assumptions = parsed.assumptions
		r.imported = { title: parsed.title, meta: parsed.meta, extraSections: parsed.extraSections }
		r.writtenHash = hash(text)
		r.changedOutside = false
	})
	return writeReviewFile(paths, store, id)
}

/** Removes a review that was never committed, with its file and tracker row. */
export async function discardReview(paths: Paths, store: ReviewStore, id: string): Promise<void> {
	const review = store.need(id)
	const file = reviewPath(paths, review)
	const committed = (await run('git', ['-C', paths.root, 'ls-files', '--error-unmatch', '--', file])).code === 0
	if (!committed && review.writtenHash && existsSync(file)) {
		if (hash(readFileSync(file, 'utf8')) !== review.writtenHash) throw new Error('The review file was changed outside the app. Delete it yourself if you no longer need it.')
		rmSync(file)
		changeTracker(paths.tracker, (t) => withoutRow(t, `${review.module}/${review.fileName}`))
	}
	store.discard(id)
}
