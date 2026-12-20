// The sidebar: every version of every module, and where its review stands.
import type { ModuleGroup, Review, Thread, ThreadState, Verdict } from '../shared/types.ts'
import { OLD_TEMPLATE, blockingFindings, isSettled } from '../shared/types.ts'
import { isApproved } from './markdown.ts'
import type { Queue } from './portal.ts'
import { versionKey } from './tracker.ts'
import type { ReviewFile, TrackerRow } from './tracker.ts'

export interface ThreadInput {
	queue: Queue | undefined
	tracker: TrackerRow[]
	files: ReviewFile[]
	reviews: Review[]
	/** Verdict of an older review file. */
	verdictOf: (file: ReviewFile) => Verdict | null
	/** What became of a version in the portal, for those without a verdict of their own. */
	outcomeOf?: (module: string, tag: string) => Verdict | null
	/** Somebody else reviews this module. */
	takenBy?: (module: string) => string | null
	/** Claude is answering a question about this review. */
	answering?: (reviewId: string) => boolean
}

/**
 * Settled means both: the tracker says the feedback was sent, and the version left the portal's queue or
 * the portal shows the answer. The portal's lists can take a long time to catch up with its page.
 */
function stateOf(review: Review | undefined, sent: boolean, reviewedAt: string | null, submittedAt: string | null, queueKnown: boolean): ThreadState {
	if (review) {
		switch (review.runStatus) {
			case 'queued':
			case 'running':
			case 'stopped':
			case 'failed':
				return review.runStatus
		}
	}
	const pending = submittedAt !== null || !queueKnown
	if (!reviewedAt) return 'to-review'
	if (!sent) return pending ? 'editing' : 'left-queue'
	if (submittedAt === null) return 'settled'
	if (submittedAt > reviewedAt) return 'resubmitted'
	return review?.delivery?.deliveredAt ? 'settled' : 'sent'
}

export function buildGroups({ queue, tracker, files, reviews, verdictOf, outcomeOf, takenBy, answering }: ThreadInput): ModuleGroup[] {
	const versions = new Map<string, { module: string; tag: string; rows: TrackerRow[]; files: ReviewFile[]; reviews: Review[]; submittedAt: string | null; newModule: boolean | null }>()
	const at = (module: string, tag: string) => {
		const key = versionKey(module, tag)
		let v = versions.get(key)
		if (!v) versions.set(key, (v = { module, tag, rows: [], files: [], reviews: [], submittedAt: null, newModule: null }))
		return v
	}
	for (const e of queue?.entries ?? []) {
		const v = at(e.module, e.tag)
		// The same version can wait twice; the newest submission counts.
		if (!v.submittedAt || e.submittedAt > v.submittedAt) v.submittedAt = e.submittedAt
		v.newModule = e.newModule
	}
	for (const r of tracker) at(r.module, r.tag).rows.push(r)
	for (const f of files) at(f.module, f.tag).files.push(f)
	for (const r of reviews) at(r.module, r.tag).reviews.push(r)

	const threads = [...versions.values()].map((v): Thread => {
		const review = v.reviews.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
		const newest = v.files[0]
		// A review with a file of its own counts by that file's row, older rows belong to earlier reviews.
		const row = review ? v.rows.find((r) => r.file === `${review.module}/${review.fileName}`) : v.rows.findLast((r) => !newest || r.file === newest.path || !r.file)
		const reviewedAt = review?.createdAt ?? newest?.at ?? (v.rows.at(-1) ? `${v.rows.at(-1)!.date}T23:59:59.000Z` : null)
		const sent = review
			? !!row?.sent || !!review.delivery?.pushedAt || !!review.delivery?.settledByHand
			: row
				? row.sent
				: v.rows.length > 0
					? v.rows.some((r) => r.sent)
					: newest !== undefined && v.submittedAt === null
		const done = review && (review.runStatus === 'finished' || review.runStatus === 'imported')
		const own = stateOf(review, sent, reviewedAt, v.submittedAt, queue !== undefined)
		const state = (own === 'to-review' || own === 'resubmitted') && takenBy?.(v.module) ? 'taken' : own
		const verdict = done ? (isApproved(review) ? 'approved' : 'changes') : !review && newest ? verdictOf(newest) : null
		return {
			module: v.module,
			tag: v.tag,
			state,
			newModule: v.newModule,
			submittedAt: v.submittedAt,
			reviewedAt,
			reviewId: review?.id ?? null,
			files: v.files.map((f) => f.path),
			verdict: verdict ?? (state === 'settled' ? (outcomeOf?.(v.module, v.tag) ?? null) : null),
			notAssigned: review?.runStatus === 'failed' && review.steps.some((s) => s.id === 'assign' && s.status === 'failed'),
			oldTemplate: review?.runStatus === 'failed' && review.steps.some((s) => s.id === 'template' && s.status === 'failed' && !!s.message?.startsWith(OLD_TEMPLATE)),
			answering: !!review && !!answering?.(review.id),
			blocking: done ? blockingFindings(review).length : null,
			open: done ? review.findings.filter((f) => f.status === 'open').length : null,
		}
	})

	const groups = new Map<string, ModuleGroup>()
	for (const t of threads) {
		const g = groups.get(t.module) ?? { module: t.module, threads: [], waitingSince: null }
		g.threads.push(t)
		groups.set(t.module, g)
	}
	for (const g of groups.values()) {
		const when = (t: Thread) => t.submittedAt ?? t.reviewedAt ?? ''
		g.threads.sort((a, b) => when(b).localeCompare(when(a)))
		g.waitingSince =
			g.threads
				.filter((t) => !isSettled(t))
				.map(when)
				.sort()[0] ?? null
	}
	// Waiting modules first, in the portal's order. Then the settled ones, latest review first.
	return [...groups.values()].sort((a, b) => {
		if (a.waitingSince && b.waitingSince) return a.waitingSince.localeCompare(b.waitingSince) || a.module.localeCompare(b.module)
		if (a.waitingSince || b.waitingSince) return a.waitingSince ? -1 : 1
		const last = (g: ModuleGroup) =>
			g.threads
				.map((t) => t.reviewedAt ?? '')
				.sort()
				.at(-1)!
		return last(b).localeCompare(last(a))
	})
}
