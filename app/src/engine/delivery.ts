// Sending a review: commit and push it here, then Claude answers in the portal, in the reviewer's browser.
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { SEVERITIES, severityInfo } from '../shared/types.ts'
import type { Delivery, PortalAction, Review } from '../shared/types.ts'
import type { PortalAnswer, PortalResult } from './assign.ts'
import { git, run } from './command.ts'
import { findingIds, isApproved, renderReview } from './markdown.ts'
import { buildOutcome, buildRun, fetchVersions, newestVersion, portalPage } from './portal.ts'
import type { PortalVersion } from './portal.ts'
import { reviewPath, writeReviewFile } from './reviewfile.ts'
import type { ReviewStore } from './store.ts'
import { withRow } from './tracker.ts'
import type { Paths } from './workspace.ts'

export interface SubmitCheck {
	ok: boolean
	/** false: worth knowing, but doesn't stop the submit. */
	stops: boolean
	text: string
}

export interface SubmitPlan {
	approved: boolean
	checks: SubmitCheck[]
	commitMessage: string
	portalUrl: string
	reviewUrl: string | null
	/** Text for the portal's comment box. Empty when there's nothing to say. */
	portalMessage: string
}

const BRANCH = 'main'

/** C1-C3, H1 */
export function blockingIds(review: Review): string {
	const ids = [...findingIds(review.findings).values()]
	return SEVERITIES.filter((s) => s.blocking)
		.map((s) => ids.filter((id) => new RegExp(`^${s.prefix}\\d+$`).test(id)).length)
		.map((n, i) => (n === 0 ? '' : n === 1 ? `${SEVERITIES[i]!.prefix}1` : `${SEVERITIES[i]!.prefix}1-${SEVERITIES[i]!.prefix}${n}`))
		.filter(Boolean)
		.join(', ')
}

const hasSuggestions = (r: Review) => r.findings.some((f) => f.status === 'open' && f.severity !== 'note')

export function commitMessage(review: Review): string {
	const verdict = !isApproved(review) ? `changes required (${blockingIds(review)})` : hasSuggestions(review) ? 'approved (non-blocking findings only)' : 'approved'
	return `${review.delivery?.commit ? 'update' : 'add'}: reviews/${review.module}/${review.fileName}. ${verdict}`
}

export function portalMessage(review: Review, url: string): string {
	if (isApproved(review)) return hasSuggestions(review) ? `Approved. A few optional suggestions are here: ${url}` : ''
	return `Here are the findings: ${url}

Please fix the critical and high findings. The rest are for you to review and decide what to do with them.

Note: The findings are AI generated and human reviewed. There may be things the AI pointed out that do not make sense to implement or change.`
}

export async function repoWebUrl(root: string): Promise<string | null> {
	const url = (await run('git', ['-C', root, 'remote', 'get-url', 'origin'])).stdout.trim()
	const m = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(url)
	return m ? `https://github.com/${m[1]}` : null
}

export async function planSubmit(paths: Paths, store: ReviewStore, id: string, versions: (m: string) => Promise<PortalVersion[]> = fetchVersions): Promise<SubmitPlan> {
	const review = writeReviewFile(paths, store, id)
	const checks: SubmitCheck[] = []
	const add = (ok: boolean, text: string, stops = true) => checks.push({ ok, text, stops })

	const branch = (await git(paths.root, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim()
	add(branch === BRANCH, branch === BRANCH ? `On branch ${BRANCH}` : `You're on branch ${branch}. Reviews are sent from ${BRANCH}.`)
	if (branch === BRANCH) {
		const fetched = await run('git', ['-C', paths.root, 'fetch', '--quiet', 'origin', BRANCH], { timeoutMs: 60_000 }).catch((e: Error) => ({ code: 1, stderr: e.message }))
		if (fetched.code !== 0) add(false, `GitHub can't be reached: ${fetched.stderr.trim()}`)
		else {
			const behind = (await git(paths.root, ['rev-list', '--count', `${BRANCH}..origin/${BRANCH}`])).trim()
			add(behind === '0', behind === '0' ? 'Up to date with GitHub' : `GitHub has ${behind} newer commits. Run \`git pull\` first.`)
			const ahead = (await git(paths.root, ['log', '--format=%h %s', `origin/${BRANCH}..${BRANCH}`]))
				.trim()
				.split('\n')
				.filter(Boolean)
				.filter((l) => !review.delivery?.commit || !review.delivery.commit.startsWith(l.split(' ')[0]!))
			if (ahead.length > 0) add(false, `These commits of yours are pushed too: ${ahead.join('; ')}`, false)
		}
	}
	add(!review.changedOutside, review.changedOutside ? 'The review file was changed outside the app. Choose which version counts.' : 'The review file is up to date')
	if (review.lint.length > 0) add(false, `The markdown has ${review.lint.length} formatting ${review.lint.length === 1 ? 'problem' : 'problems'}`, false)
	const unsure = review.findings.filter(
		(f) => f.status === 'open' && severityInfo(f.severity).blocking && (f.verification === 'uncertain' || f.verification === 'pending' || f.verification === 'failed'),
	)
	if (unsure.length > 0) add(false, `${unsure.length} blocking ${unsure.length === 1 ? 'finding needs' : 'findings need'} your check`, false)

	const status = await versions(review.module)
		.then((v) => newestVersion(v, review.tag)?.status ?? 'not found')
		.catch((e: Error) => e.message)
	add(status === 'PENDING', status === 'PENDING' ? 'The version is waiting for review in the portal' : `The portal shows this version as: ${status}`)

	const web = await repoWebUrl(paths.root)
	const reviewUrl = web ? `${web}/blob/${BRANCH}/reviews/${review.module}/${review.fileName}` : null
	return {
		approved: isApproved(review),
		checks,
		commitMessage: commitMessage(review),
		portalUrl: portalPage(review.module),
		reviewUrl,
		portalMessage: portalMessage(review, reviewUrl ?? '(link to the review)'),
	}
}

/**
 * Commits only this review and its tracker row, then pushes main. Other changes in the folder,
 * staged or not, stay exactly as they are.
 */
export async function commitAndPush(paths: Paths, store: ReviewStore, id: string, versions?: (m: string) => Promise<PortalVersion[]>): Promise<Review> {
	const plan = await planSubmit(paths, store, id, versions)
	const stopping = plan.checks.filter((c) => !c.ok && c.stops)
	if (stopping.length > 0) throw new Error(stopping.map((c) => c.text).join('\n'))
	const review = store.need(id)
	const rel = (file: string) => relative(paths.root, file).split(sep).join('/')
	const file = rel(reviewPath(paths, review))
	const tracker = rel(paths.tracker)

	const index = join(store.folder(id), 'submit.index')
	const withIndex = { env: { ...process.env, GIT_INDEX_FILE: index } }
	try {
		rmSync(index, { force: true })
		await git(paths.root, ['read-tree', 'HEAD'], withIndex)
		const committedTracker = await git(paths.root, ['show', `HEAD:${tracker}`])
		const row = { sent: true, module: review.module, tag: review.tag, date: review.createdAt.slice(0, 10), file: `${review.module}/${review.fileName}` }
		for (const [path, text] of [
			[file, renderReview(review)],
			[tracker, withRow(committedTracker, row)],
		] as const) {
			const blob = (await git(paths.root, ['hash-object', '-w', '--stdin'], { input: text })).trim()
			await git(paths.root, ['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`], withIndex)
		}
		const changed = (await run('git', ['-C', paths.root, 'diff', '--cached', '--quiet', 'HEAD'], withIndex)).code !== 0
		if (changed) {
			await git(paths.root, ['commit', '--quiet', '-m', plan.commitMessage], withIndex)
			await git(paths.root, ['reset', '--quiet', '--', file, tracker])
		}
	} finally {
		rmSync(index, { force: true })
		if (existsSync(`${index}.lock`)) rmSync(`${index}.lock`)
	}
	const commit = (await git(paths.root, ['log', '-1', '--format=%H', '--', file])).trim()
	store.update(id, (r) => {
		r.delivery = { ...r.delivery, commit, pushError: undefined }
	})
	writeReviewFile(paths, store, id) // ✅ in the folder too

	const pushed = await run('git', ['-C', paths.root, 'push', 'origin', BRANCH], { timeoutMs: 120_000 }).catch((e: Error) => ({ code: 1, stderr: e.message }))
	return store.update(id, (r) => {
		if (pushed.code === 0) Object.assign(r.delivery!, { pushedAt: new Date().toISOString(), portalStatus: 'PENDING' })
		else r.delivery!.pushError = `The review is committed, but pushing failed: ${pushed.stderr.trim().split('\n').slice(-3).join(' ')}`
	})
}

export const isWaitingForPortal = (d: Delivery | undefined): boolean => !!d?.pushedAt && (!d.deliveredAt || (d.portalStatus === 'APPROVED' && (!d.build || d.build.outcome === 'waiting')))

/** Looks whether the reviewer clicked in the portal, and how the build of an approved version went. */
export async function refreshDelivery(store: ReviewStore, id: string, versions: (m: string) => Promise<PortalVersion[]> = fetchVersions): Promise<void> {
	const review = store.need(id)
	if (review.delivery?.portalAction?.state === 'done' && !review.delivery.deliveredAt) answered(store, id)
	const d = store.need(id).delivery
	const version = newestVersion(await versions(review.module), review.tag)
	if (!version || !d) return
	// The portal's API can show PENDING for a long while after its page shows the answer.
	const next: Delivery = { ...d, portalStatus: version.status === 'PENDING' && d.deliveredAt ? d.portalStatus : version.status }
	if (version.status !== 'PENDING') next.deliveredAt ??= new Date().toISOString()
	if (version.status === 'APPROVED' || version.status === 'FAILED') {
		next.build = { outcome: buildOutcome(version, await buildRun(version.buildLogUrl)), logUrl: version.buildLogUrl, checkedAt: new Date().toISOString() }
	}
	const { checkedAt: _a, ...before } = d.build ?? { checkedAt: '' }
	const { checkedAt: _b, ...after } = next.build ?? { checkedAt: '' }
	if (next.portalStatus === d.portalStatus && next.deliveredAt === d.deliveredAt && JSON.stringify(before) === JSON.stringify(after)) return
	store.update(id, (r) => {
		r.delivery = next
	})
}

export const readReviewText = (paths: Paths, review: Review): string => readFileSync(reviewPath(paths, review), 'utf8')

/** Claude saw the answer on the portal's page: that counts, whatever the portal's API says yet. Status names as the API has them. */
function answered(store: ReviewStore, id: string): void {
	store.update(id, (r) => {
		r.delivery = { ...r.delivery, portalStatus: isApproved(r) ? 'APPROVED' : 'REJECTED', deliveredAt: r.delivery?.deliveredAt ?? new Date().toISOString() }
	})
}

/** Who clicks in the portal: Claude in the reviewer's browser, or a stand-in in tests. */
export type PortalHand = (answer: PortalAnswer, onActivity: (text: string) => void) => Promise<PortalResult>

const STATUS: Record<string, string> = { 'changes-requested': 'Changes requested', approved: 'Approved' }

/**
 * After the push: requests changes or approves in the portal, as the review's verdict says. It only acts
 * while the version waits for review, and each call clicks at most once.
 */
export async function sendInPortal(
	paths: Paths,
	store: ReviewStore,
	id: string,
	hand: PortalHand,
	versions: (m: string) => Promise<PortalVersion[]> = fetchVersions,
	webUrl: (root: string) => Promise<string | null> = repoWebUrl,
): Promise<void> {
	const review = store.need(id)
	const d = review.delivery
	if (!d?.pushedAt || d.deliveredAt || d.portalAction?.state === 'running') return
	const startedAt = new Date().toISOString()
	const set = (a: Omit<PortalAction, 'startedAt'>) =>
		store.update(id, (r) => {
			r.delivery = { ...r.delivery, portalAction: { ...a, startedAt } }
		})
	set({ state: 'running', activity: 'Looking at the portal' })
	try {
		const status = newestVersion(await versions(review.module), review.tag)?.status ?? 'not found'
		if (status !== 'PENDING') {
			await refreshDelivery(store, id, versions)
			return void set({ state: 'failed', problem: `The portal shows ${review.tag} as ${status.toLowerCase()}, not as waiting for review. Nothing was clicked.` })
		}
		const web = await webUrl(paths.root)
		if (!web) throw new Error("The repository's address on GitHub isn't known, so there is no link to the review.")
		const approve = isApproved(review)
		const answer = await hand({ module: review.module, tag: review.tag, approve, message: portalMessage(review, `${web}/blob/${BRANCH}/reviews/${review.module}/${review.fileName}`) }, (activity) =>
			store.update(id, (r) => {
				if (r.delivery?.portalAction?.state === 'running') r.delivery.portalAction.activity = activity
			}),
		)
		const wanted = approve ? 'approved' : 'changes-requested'
		const already = answer.outcome === 'not-waiting' && new RegExp(STATUS[wanted]!, 'i').test(answer.status ?? '')
		if (answer.outcome !== wanted && !already) {
			const problem =
				answer.outcome === 'not-waiting'
					? `The portal already shows ${answer.status ?? 'another answer'} for ${review.tag}. Nothing was clicked.`
					: (answer.problem ?? `The portal shows ${answer.status ?? 'something else'}.`)
			return void set({ state: 'failed', problem })
		}
		set({ state: 'done' })
		answered(store, id)
	} catch (e) {
		set({ state: 'failed', problem: (e as Error).message })
	}
}
