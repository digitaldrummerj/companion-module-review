import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { Assigner } from '../engine/assign.ts'
import { commitAndPush, isWaitingForPortal, planSubmit, refreshDelivery, repoWebUrl } from '../engine/delivery.ts'
import { addDismissal, addFinding, confirmFinding, dropFinding, editAssumption, moveFinding, patchFinding, resetFinding, restoreFinding, setRule } from '../engine/edits.ts'
import type { FindingPatch } from '../engine/edits.ts'
import { git, run } from '../engine/command.ts'
import { findingIds, isApproved, parseReview, renderReview } from '../engine/markdown.ts'
import { fetchQueue, githubUser, loadQueue, saveQueue } from '../engine/portal.ts'
import type { Queue } from '../engine/portal.ts'
import { discardReview, hash, loadReviewFile, writeReviewFile } from '../engine/reviewfile.ts'
import { loadGroups, loadRules, loadSettings, resolveRules } from '../engine/rules.ts'
import { Runner } from '../engine/runner.ts'
import { ReviewStore, readJson, writeFileSafely } from '../engine/store.ts'
import { buildGroups } from '../engine/threads.ts'
import { changeTracker, listReviewFiles, readTracker, withRow } from '../engine/tracker.ts'
import type { ReviewFile } from '../engine/tracker.ts'
import { assertModuleName, assertTag } from '../engine/workspace.ts'
import type { Paths } from '../engine/workspace.ts'
import { DEFAULT_SETTINGS, isSeverity } from '../shared/types.ts'
import type { AppSettings, PlanUsage, Review, RuleSetting, Scope, Severity, Workspace } from '../shared/types.ts'
import { checkSetup } from './doctor.ts'
import { HttpError } from './http.ts'
import type { App } from './http.ts'

const QUEUE_MINUTES = 15
const str = (v: unknown, name: string): string => {
	if (typeof v !== 'string' || !v) throw new HttpError(400, `${name} is missing`)
	return v
}

export interface Api {
	runner: Runner
	stop: () => void
}

export function addApi(app: App, paths: Paths, options: { claudeCommand?: string; offline?: boolean; port?: number; portal?: string } = {}): Api {
	const store = new ReviewStore(paths.data)
	const settingsFile = join(paths.data, 'settings.json')
	let settings: AppSettings = { ...DEFAULT_SETTINGS, ...readJson<Partial<AppSettings>>(settingsFile) }
	let usage: PlanUsage | null = null
	let queue: Queue | undefined = loadQueue(paths.data)
	let queueError: string | null = null
	let user: string | null | undefined

	const onUsage = (u: PlanUsage) => {
		// The window closest to its limit is the one that matters.
		if (!usage || u.utilization >= usage.utilization || u.window === usage.window) usage = u
		app.send({ type: 'workspace' })
	}
	const whoAmI = async () => (user ??= options.offline ? null : await githubUser())
	const assigner = new Assigner({
		dataDir: paths.data,
		user: whoAmI,
		settings: () => settings,
		onChange: () => app.send({ type: 'threads' }),
		onUsage,
		claudeCommand: options.claudeCommand,
		portal: options.portal,
	})
	const runner = new Runner({
		paths,
		store,
		settings: () => settings,
		claudeCommand: options.claudeCommand,
		appPort: options.port,
		assign: (module, signal, activity) => assigner.assign(module, signal, activity),
		onUsage,
	})
	store.on('change', (r) => app.send({ type: 'review', id: r.id }))
	store.on('removed', (id) => app.send({ type: 'removed', id }))

	// ── Workspace and queue ────────────────────────────────────────────────────

	const refreshQueue = async () => {
		if (options.offline) return
		try {
			queue = await fetchQueue()
			queueError = null
			saveQueue(paths.data, queue)
		} catch (e) {
			queueError = (e as Error).message
		}
		app.send({ type: 'threads' })
		app.send({ type: 'workspace' })
	}

	const verdicts = new Map<string, { time: number; verdict: 'approved' | 'changes' | null }>()
	const verdictOf = (f: ReviewFile) => {
		const full = join(paths.reviews, f.path)
		const time = statSync(full).mtimeMs
		const known = verdicts.get(f.path)
		if (known?.time === time) return known.verdict
		const m = /^## .*Verdict.*$[\s\S]{0,200}/im.exec(readFileSync(full, 'utf8'))?.[0]
		const verdict = !m ? null : m.includes('✅') ? 'approved' : m.includes('❌') ? 'changes' : null
		verdicts.set(f.path, { time, verdict })
		return verdict
	}

	app.on('GET', '/api/workspace', async (): Promise<Workspace> => {
		await whoAmI()
		return {
			root: paths.root,
			branch: (await git(paths.root, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => '')).trim(),
			user: user ?? null,
			repoUrl: await repoWebUrl(paths.root),
			queueFetchedAt: queue?.fetchedAt ?? null,
			queueError,
			settings,
			usage,
		}
	})
	app.on('GET', '/api/threads', () =>
		buildGroups({ queue, tracker: readTracker(paths.tracker), files: listReviewFiles(paths.reviews), reviews: store.all(), verdictOf }).map((g) => ({
			...g,
			reviewer: assigner.reviewer(g.module),
			assigning: assigner.busy.has(g.module),
		})),
	)
	app.on('POST', '/api/queue/refresh', refreshQueue)
	app.on('GET', '/api/setup', () => checkSetup(paths))
	app.on('POST', '/api/templates/update', async () => {
		if (runner.running > 0) throw new HttpError(409, 'Wait until the running reviews are done. They compare with the templates.')
		const r = await run('pwsh', ['-NoProfile', '-File', join(paths.scripts, 'update-templates.ps1')], {
			env: { ...process.env, COMPANION_REVIEW_ROOT: paths.root, COMPANION_TEMPLATES_DIR: paths.templates },
			timeoutMs: 180_000,
		})
		if (r.code !== 0) throw new HttpError(500, r.output.trim().slice(-800))
		return { output: r.stdout.trim() }
	})
	app.on('PUT', '/api/settings', ({ body }) => {
		const next = { ...settings }
		for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]) {
			if (body[key] === undefined) continue
			if (typeof body[key] !== typeof DEFAULT_SETTINGS[key]) throw new HttpError(400, `${key} has the wrong type`)
			Object.assign(next, { [key]: body[key] })
		}
		next.parallelCalls = Math.min(8, Math.max(1, Math.round(next.parallelCalls)))
		next.parallelReviews = Math.min(4, Math.max(1, Math.round(next.parallelReviews)))
		next.minutesPerCall = Math.min(60, Math.max(2, Math.round(next.minutesPerCall)))
		if (!['tag', 'module', 'both'].includes(next.defaultScope)) throw new HttpError(400, 'Unknown scope')
		for (const m of [next.model, next.verifyModel]) if (m && !/^[\w.[\]-]+$/.test(m)) throw new HttpError(400, `"${m}" is not a model name`)
		settings = next
		writeFileSafely(settingsFile, JSON.stringify(settings, null, '\t'))
		app.send({ type: 'workspace' })
		return settings
	})

	// ── Who reviews what ───────────────────────────────────────────────────────

	app.on('POST', '/api/reviewers', () => assigner.lookUp([...new Set((queue?.entries ?? []).map((e) => e.module))]))
	app.on('POST', '/api/assign', async ({ body }) => {
		const result = await assigner.assign(assertModuleName(str(body.module, 'module')))
		if (result.outcome === 'failed') throw new HttpError(502, result.problem ?? "It didn't work, and Claude gave no reason")
		return result
	})

	// ── Reviews ────────────────────────────────────────────────────────────────

	/** Findings with their ids, so the page and the file always show the same ones. */
	const view = (r: Review) => ({ ...r, ids: Object.fromEntries(findingIds(r.findings)), approved: isApproved(r) })
	const edit = (id: string, change: (r: Review) => void) => {
		store.update(id, change)
		return view(writeReviewFile(paths, store, id))
	}
	const editable = (id: string) => {
		const r = store.get(id)
		if (!r) throw new HttpError(404, 'This review is gone')
		return r
	}

	app.on('POST', '/api/reviews', ({ body }) => {
		const scope = (body.scope ?? settings.defaultScope) as Scope
		if (!['tag', 'module', 'both'].includes(scope)) throw new HttpError(400, 'Unknown scope')
		return view(runner.start({ module: str(body.module, 'module'), tag: str(body.tag, 'tag'), scope }))
	})
	/** Several at once. Each one first makes you the reviewer. */
	app.on('POST', '/api/reviews/several', ({ body }) => {
		const scope = (body.scope ?? settings.defaultScope) as Scope
		if (!['tag', 'module', 'both'].includes(scope)) throw new HttpError(400, 'Unknown scope')
		const versions = (Array.isArray(body.versions) ? body.versions : []) as { module?: unknown; tag?: unknown }[]
		const checked = versions.map((v) => ({ module: assertModuleName(str(v.module, 'module')), tag: assertTag(str(v.tag, 'tag')) }))
		for (const v of checked) runner.start({ ...v, scope, assign: true })
	})
	app.on('POST', '/api/stop-all', () => runner.stopAll())
	app.on('POST', '/api/resume-all', () => runner.resumeAll())
	app.on('GET', '/api/reviews/:id', ({ params }) => view(editable(params.id!)))
	app.on('POST', '/api/reviews/:id/stop', ({ params }) => runner.stop(params.id!))
	app.on('POST', '/api/reviews/:id/resume', ({ params }) => runner.resume(params.id!))
	app.on('POST', '/api/reviews/:id/discard', async ({ params }) => {
		const r = editable(params.id!)
		if (r.runStatus === 'running' || r.runStatus === 'queued') throw new HttpError(409, 'Stop the review first')
		await discardReview(paths, store, r.id)
	})
	app.on('GET', '/api/reviews/:id/markdown', ({ params }) => ({ markdown: renderReview(editable(params.id!)) }))
	app.on('POST', '/api/reviews/:id/file', ({ params, body }) => {
		editable(params.id!)
		return view(body.use === 'file' ? loadReviewFile(paths, store, params.id!) : writeReviewFile(paths, store, params.id!, true))
	})

	// ── Findings ───────────────────────────────────────────────────────────────

	app.on('PATCH', '/api/reviews/:id/findings/:uid', ({ params, body }) => edit(params.id!, (r) => patchFinding(r, params.uid!, body as FindingPatch)))
	app.on('POST', '/api/reviews/:id/findings', ({ params, body }) => {
		if (!isSeverity(body.severity)) throw new HttpError(400, 'Unknown severity')
		let uid = ''
		const review = edit(params.id!, (r) => {
			uid = addFinding(r, body.severity as Severity)
		})
		return { review, uid }
	})
	app.on('POST', '/api/reviews/:id/findings/:uid/drop', ({ params, body }) => {
		const review = editable(params.id!)
		const f = review.findings.find((x) => x.uid === params.uid)
		if (!f) throw new HttpError(404, 'This finding is gone')
		const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
		if (body.remember === 'finding') {
			addDismissal(paths.rules, review.module, { rule: f.ruleId, about: f.title, ...(reason ? { reason } : {}), date: new Date().toISOString().slice(0, 10) })
		} else if (body.remember === 'rule') {
			setRule(paths.rules, review.module, f.ruleId, { severity: 'off', reason: reason || undefined })
		}
		return edit(review.id, (r) => {
			const also = body.remember === 'rule' ? r.findings.filter((x) => x.ruleId === f.ruleId && x.status === 'open') : []
			for (const x of new Set([f.uid, ...also.map((y) => y.uid)])) dropFinding(r, x, reason || (body.remember === 'rule' ? `Rule turned off for ${r.module}` : ''))
		})
	})
	app.on('POST', '/api/reviews/:id/findings/:uid/restore', ({ params }) => edit(params.id!, (r) => restoreFinding(r, params.uid!)))
	app.on('POST', '/api/reviews/:id/findings/:uid/reset', ({ params }) => edit(params.id!, (r) => resetFinding(r, params.uid!)))
	app.on('POST', '/api/reviews/:id/findings/:uid/confirm', ({ params }) => edit(params.id!, (r) => confirmFinding(r, params.uid!)))
	app.on('POST', '/api/reviews/:id/findings/:uid/move', ({ params, body }) => edit(params.id!, (r) => moveFinding(r, params.uid!, body.by === -1 ? -1 : 1)))
	app.on('PATCH', '/api/reviews/:id/assumptions/:uid', ({ params, body }) => edit(params.id!, (r) => editAssumption(r, params.uid!, body)))

	// ── Older reviews ──────────────────────────────────────────────────────────

	const olderFile = (module: string, name: string) => {
		assertModuleName(module)
		const f = listReviewFiles(paths.reviews).find((x) => x.path === `${module}/${name}`)
		if (!f) throw new HttpError(404, 'There is no such review file')
		return { ...f, text: readFileSync(join(paths.reviews, f.path), 'utf8') }
	}
	app.on('GET', '/api/files/:module/:name', ({ params }) => {
		const f = olderFile(params.module!, params.name!)
		return { markdown: f.text, sent: readTracker(paths.tracker).some((r) => r.file === f.path && r.sent), problems: parseReview(f.text).problems }
	})
	app.on('POST', '/api/files/:module/:name/open', ({ params }) => {
		const f = olderFile(params.module!, params.name!)
		const open = store.all().find((r) => r.module === f.module && r.fileName === params.name)
		if (open) return view(open)
		if (readTracker(paths.tracker).some((r) => r.file === f.path && r.sent)) throw new HttpError(409, 'This review was sent already')
		const p = parseReview(f.text)
		if (p.problems.length > 0) throw new HttpError(409, `This file can't be edited here: ${p.problems.join('; ')}`)
		const id = `${f.module}-${f.tag}-${f.at.slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}`
		store.add({
			id,
			module: f.module,
			tag: f.tag,
			previousTag: null,
			newModule: false,
			scope: 'tag',
			createdAt: f.at,
			updatedAt: new Date().toISOString(),
			runStatus: 'imported',
			steps: [],
			warnings: [],
			findings: p.findings,
			assumptions: p.assumptions,
			imported: { title: p.title, meta: p.meta, extraSections: p.extraSections },
			fileName: params.name!,
			writtenHash: hash(f.text),
			lint: [],
		})
		return view(store.need(id))
	})

	// ── Sending ────────────────────────────────────────────────────────────────

	app.on('GET', '/api/reviews/:id/submit', ({ params }) => planSubmit(paths, store, editable(params.id!).id))
	let submitting = false
	app.on('POST', '/api/reviews/:id/submit', async ({ params }) => {
		const r = editable(params.id!)
		if (r.runStatus !== 'finished' && r.runStatus !== 'imported') throw new HttpError(409, 'The review is not finished yet')
		if (submitting) throw new HttpError(409, 'Another review is being sent')
		submitting = true
		try {
			return view(await commitAndPush(paths, store, r.id))
		} finally {
			submitting = false
		}
	})
	app.on('POST', '/api/reviews/:id/portal', async ({ params }) => {
		await refreshDelivery(store, params.id!)
		return view(store.need(params.id!))
	})

	/** For a review that was sent some other way: ✅ in the tracker. */
	app.on('POST', '/api/settle', ({ body }) => {
		const module = assertModuleName(str(body.module, 'module'))
		const own = store.all().find((r) => r.id === body.review)
		if (own) {
			edit(own.id, (r) => {
				r.delivery = { ...r.delivery, settledByHand: true }
			})
		} else {
			const row = readTracker(paths.tracker).find((r) => r.module === module && r.file === body.file)
			if (!row?.file) throw new HttpError(404, 'The tracker has no row for this review')
			changeTracker(paths.tracker, (t) => withRow(t, { ...row, file: row.file!, sent: true }))
		}
		app.send({ type: 'threads' })
	})

	// ── Rules ──────────────────────────────────────────────────────────────────

	app.on('GET', '/api/rules', ({ query }) => {
		const module = query.get('module')
		if (module) assertModuleName(module)
		const latest = module
			? store
					.all()
					.filter((r) => r.module === module && r.facts)
					.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
			: undefined
		const target = latest && { facts: latest.facts!, tag: latest.tag, previousTag: latest.previousTag, newModule: latest.newModule }
		const forModule = module ? loadSettings(paths.rules, module) : { rules: {}, dismissed: [] }
		return {
			rules: resolveRules(loadRules(paths.rules), loadSettings(paths.rules), forModule, target),
			groups: loadGroups(paths.rules).map(({ id, title }) => ({ id, title })),
			dismissed: forModule.dismissed,
			modules: [...new Set([...store.all().map((r) => r.module), ...(queue?.entries ?? []).map((e) => e.module)])].sort(),
		}
	})
	app.on('PUT', '/api/rules', ({ body }) => {
		const module = typeof body.module === 'string' && body.module ? assertModuleName(body.module) : null
		const id = str(body.rule, 'rule')
		if (!loadRules(paths.rules).some((r) => r.id === id)) throw new HttpError(404, `No rule ${id}`)
		const s = (body.setting ?? {}) as RuleSetting
		if (s.severity && s.severity !== 'on' && s.severity !== 'off' && !isSeverity(s.severity)) throw new HttpError(400, 'Unknown severity')
		const before = loadSettings(paths.rules, module).rules[id] ?? {}
		setRule(paths.rules, module, id, { ...before, severity: s.severity, reason: s.reason, note: s.note })
		app.send({ type: 'rules' })
	})

	// ── In the background ──────────────────────────────────────────────────────

	const age = (iso: string | undefined) => (iso ? Date.now() - Date.parse(iso) : Infinity)
	const tick = async () => {
		if (options.offline) return
		if (age(queue?.fetchedAt) > QUEUE_MINUTES * 60_000) await refreshQueue()
		for (const r of store.all()) {
			// After a day, someone has to look anyway.
			if (!isWaitingForPortal(r.delivery) || age(r.delivery!.pushedAt) > 24 * 3600_000) continue
			const before = r.delivery!.deliveredAt
			await refreshDelivery(store, r.id).catch(() => {})
			if (store.get(r.id)?.delivery?.deliveredAt !== before) await refreshQueue()
		}
	}
	let ticking = false
	const timer = setInterval(() => {
		if (ticking) return
		ticking = true
		void tick().finally(() => (ticking = false))
	}, 30_000)
	void tick()

	return {
		runner,
		stop: () => {
			clearInterval(timer)
			runner.stopAll('The app was closed before this review started.')
		},
	}
}
