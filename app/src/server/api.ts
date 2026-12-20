import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { Assigner } from '../engine/assign.ts'
import { Chats } from '../engine/chat.ts'
import { commitAndPush, isWaitingForPortal, planSubmit, refreshDelivery, repoWebUrl, sendInPortal } from '../engine/delivery.ts'
import type { PortalHand } from '../engine/delivery.ts'
import { addDismissal, addFinding, confirmFinding, dropFinding, editAssumption, moveFinding, patchFinding, resetFinding, restoreFinding, setRule } from '../engine/edits.ts'
import type { FindingPatch } from '../engine/edits.ts'
import { git, run } from '../engine/command.ts'
import { findingIds, isApproved, parseReview, renderReview } from '../engine/markdown.ts'
import { fetchQueue, fetchVersions, githubUser, loadQueue, newestVersion, saveQueue } from '../engine/portal.ts'
import type { Queue } from '../engine/portal.ts'
import { discardReview, hash, loadReviewFile, writeReviewFile } from '../engine/reviewfile.ts'
import { loadGroups, loadRules, loadSettings, resolveRules } from '../engine/rules.ts'
import { Runner } from '../engine/runner.ts'
import { ReviewStore, readJson, writeFileSafely } from '../engine/store.ts'
import { addMissingTemplateSources, sent } from '../engine/templates.ts'
import { buildGroups } from '../engine/threads.ts'
import { changeTracker, listReviewFiles, readTracker, withRow } from '../engine/tracker.ts'
import type { ReviewFile } from '../engine/tracker.ts'
import { assertModuleName, assertTag } from '../engine/workspace.ts'
import type { Paths } from '../engine/workspace.ts'
import { DEFAULT_SETTINGS, EFFORTS, MOST_REVIEWS, isSeverity } from '../shared/types.ts'
import type { AppSettings, PlanUsage, Review, RuleSetting, Scope, Severity, Verdict, Workspace } from '../shared/types.ts'
import { checkSetup } from './doctor.ts'
import { HttpError, NO_ANSWER } from './http.ts'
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
	const answerInPortal: PortalHand = (answer, onActivity) => assigner.answer(answer, undefined, onActivity)
	// Claude was in the portal when the app closed. Whether it clicked is for the reviewer to look at.
	for (const r of store.all()) {
		if (r.delivery?.portalAction?.state !== 'running') continue
		store.update(r.id, (x) => {
			x.delivery!.portalAction = {
				...x.delivery!.portalAction!,
				state: 'failed',
				activity: undefined,
				problem: 'The app was closed while Claude was in the portal. Look at the portal before you try again.',
			}
		})
	}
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
	// Review files that weren't sent follow how this version of the app writes them. A file changed by hand is left alone.
	void addMissingTemplateSources(store)
		.then(() => {
			for (const r of store.all()) if (!sent(r)) writeReviewFile(paths, store, r.id)
		})
		.catch((e: Error) => console.error(`Updating the review files: ${e.message}`))

	// ── Workspace and queue ────────────────────────────────────────────────────

	const refreshQueue = async () => {
		if (options.offline) return
		try {
			queue = await fetchQueue()
			queueError = null
			saveQueue(paths.data, queue)
			assigner.forgetOthers(queue.entries.map((e) => e.module))
		} catch (e) {
			queueError = (e as Error).message
		}
		app.send({ type: 'threads' })
		app.send({ type: 'workspace' })
	}

	const verdicts = new Map<string, { time: number; verdict: Verdict | null }>()
	const verdictOf = (f: ReviewFile) => {
		const full = join(paths.reviews, f.path)
		const time = statSync(full).mtimeMs
		const known = verdicts.get(f.path)
		if (known?.time === time) return known.verdict
		const m = /^## .*Verdict.*$[\s\S]{0,200}/im.exec(readFileSync(full, 'utf8'))?.[0]
		const heading = m?.split('\n')[0] ?? ''
		const verdict = !m ? null : m.includes('✅') || /verdict:\W*approved/i.test(heading) ? 'approved' : m.includes('❌') || /verdict:\W*changes? re(quired|quested)/i.test(heading) ? 'changes' : null
		verdicts.set(f.path, { time, verdict })
		return verdict
	}

	// Some older reviews don't say how they ended. The portal does, and that no longer changes.
	const outcomesFile = join(paths.data, 'cache', 'outcomes.json')
	const outcomes = readJson<Record<string, string>>(outcomesFile) ?? {}
	const OUTCOMES: Record<string, Verdict> = { APPROVED: 'approved', REJECTED: 'changes', WITHDRAWN: 'withdrawn' }
	const outcomeOf = (module: string, tag: string) => OUTCOMES[outcomes[`${module}@${tag}`] ?? ''] ?? null
	const groupsNow = () =>
		buildGroups({
			queue,
			tracker: readTracker(paths.tracker),
			files: listReviewFiles(paths.reviews),
			reviews: store.all(),
			verdictOf,
			outcomeOf,
			takenBy: (module) => assigner.takenBy(module, user),
			answering: (id) => chats.answering(id),
		})
	const lookUpOutcomes = async () => {
		const unknown = groupsNow()
			.flatMap((g) => g.threads)
			.filter((t) => t.state === 'settled' && !t.verdict && !(`${t.module}@${t.tag}` in outcomes))
		for (const t of unknown) {
			const versions = await fetchVersions(t.module)
			outcomes[`${t.module}@${t.tag}`] = newestVersion(versions, t.tag)?.status ?? 'UNKNOWN'
		}
		if (unknown.length === 0) return
		writeFileSafely(outcomesFile, JSON.stringify(outcomes, null, '\t'))
		app.send({ type: 'threads' })
	}

	app.on('GET', '/api/workspace', async (): Promise<Workspace> => {
		await whoAmI()
		return {
			root: paths.root,
			platform: process.platform,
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
		groupsNow().map((g) => ({
			...g,
			reviewer: assigner.takenBy(g.module, user) ?? assigner.reviewer(g.module),
			assigning: assigner.busy.has(g.module),
		})),
	)
	app.on('POST', '/api/queue/refresh', refreshQueue)
	app.on('GET', '/api/setup', () => checkSetup(paths))
	/** On the computer the app runs on, which may not be the one that shows the page. */
	app.on('POST', '/api/open-folder', async ({ body }) => {
		const folder = { root: paths.root, reviews: paths.reviews, rules: paths.rules, modules: paths.modules }[str(body.folder, 'folder')]
		if (!folder || !existsSync(folder)) throw new HttpError(404, "This folder doesn't exist yet")
		const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open'
		const r = await run(command, [folder], { timeoutMs: 15_000 })
		// Explorer says 1 also when it worked.
		if (r.code !== 0 && process.platform !== 'win32') throw new HttpError(500, r.output.trim() || "The folder couldn't be opened")
	})
	/** resume: then goes on with every review that stopped or failed. */
	app.on('POST', '/api/templates/update', async ({ body }) => {
		// Without -Yes the script may ask something, get no answer, change nothing and still report success.
		const args = ['-NoProfile', '-File', join(paths.scripts, 'update-templates.ps1'), '-Yes']
		const env = { ...process.env, COMPANION_REVIEW_ROOT: paths.root, COMPANION_TEMPLATES_DIR: paths.templates }
		const r = await runner.alone(() => run('pwsh', args, { env, timeoutMs: 180_000 }))
		if (r.code !== 0) throw new HttpError(500, r.output.trim().slice(-800))
		if (body.resume === true) runner.resumeAll()
		return { output: r.stdout.trim() }
	})
	app.on('PUT', '/api/settings', ({ body }) => {
		const next = { ...settings }
		for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]) {
			if (body[key] === undefined) continue
			if (typeof body[key] !== typeof DEFAULT_SETTINGS[key]) throw new HttpError(400, `${key} has the wrong type`)
			Object.assign(next, { [key]: body[key] })
		}
		next.parallelReviews = Math.min(MOST_REVIEWS, Math.max(1, Math.round(next.parallelReviews)))
		if (!['tag', 'module', 'both'].includes(next.defaultScope)) throw new HttpError(400, 'Unknown scope')
		if (next.model && !/^\w[\w.[\]-]*$/.test(next.model)) throw new HttpError(400, `"${next.model}" is not a model name`)
		if (next.effort && !EFFORTS.includes(next.effort)) throw new HttpError(400, 'Unknown effort level')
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
		return view(runner.start({ module: str(body.module, 'module'), tag: str(body.tag, 'tag'), scope, assign: true }))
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
	app.on('POST', '/api/reviews/:id/resume', ({ params, body }) => runner.resume(params.id!, body.assigned === true))
	app.on('POST', '/api/reviews/:id/discard', async ({ params }) => {
		const r = editable(params.id!)
		if (r.runStatus === 'running' || r.runStatus === 'queued') throw new HttpError(409, 'Stop the review first')
		if (chats.answering(r.id)) throw new HttpError(409, 'Claude is still answering you. Stop that first')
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
	/** remember: "finding" also keeps it away from later versions, "rule" turns its rule off for the module. */
	const dropAndRemember = (id: string, uid: string, reason: string, remember: string) => {
		const review = editable(id)
		const f = review.findings.find((x) => x.uid === uid)
		if (!f) throw new HttpError(404, 'This finding is gone')
		if (remember === 'finding') {
			addDismissal(paths.rules, review.module, { rule: f.ruleId, about: f.title, ...(reason ? { reason } : {}), date: new Date().toISOString().slice(0, 10) })
		} else if (remember === 'rule') {
			setRule(paths.rules, review.module, f.ruleId, { severity: 'off', reason: reason || undefined })
		}
		return edit(review.id, (r) => {
			const also = remember === 'rule' ? r.findings.filter((x) => x.ruleId === f.ruleId && x.status === 'open') : []
			for (const x of new Set([f.uid, ...also.map((y) => y.uid)])) dropFinding(r, x, reason || (remember === 'rule' ? `Rule turned off for ${r.module}` : ''))
		})
	}
	app.on('POST', '/api/reviews/:id/findings/:uid/drop', ({ params, body }) =>
		dropAndRemember(params.id!, params.uid!, typeof body.reason === 'string' ? body.reason.trim() : '', String(body.remember ?? 'review')),
	)
	app.on('POST', '/api/reviews/:id/findings/:uid/restore', ({ params }) => edit(params.id!, (r) => restoreFinding(r, params.uid!)))
	app.on('POST', '/api/reviews/:id/findings/:uid/reset', ({ params }) => edit(params.id!, (r) => resetFinding(r, params.uid!)))
	app.on('POST', '/api/reviews/:id/findings/:uid/confirm', ({ params }) => edit(params.id!, (r) => confirmFinding(r, params.uid!)))
	app.on('POST', '/api/reviews/:id/findings/:uid/move', ({ params, body }) => edit(params.id!, (r) => moveFinding(r, params.uid!, body.by === -1 ? -1 : 1)))
	app.on('PATCH', '/api/reviews/:id/assumptions/:uid', ({ params, body }) => edit(params.id!, (r) => editAssumption(r, params.uid!, body)))

	// ── Conversation ───────────────────────────────────────────────────────────

	const chats = new Chats({
		paths,
		store,
		settings: () => settings,
		edit: (id, change) => void edit(id, change),
		drop: (id, uid, reason, remember) => void dropAndRemember(id, uid, reason, remember),
		onChange: (id) => app.send({ type: 'chat', id }),
		onState: () => app.send({ type: 'threads' }),
		onUsage,
		port: options.port ?? 0,
		claudeCommand: options.claudeCommand,
	})
	app.on('GET', '/api/reviews/:id/chat', ({ params }) => chats.messages(editable(params.id!).id))
	app.on('POST', '/api/reviews/:id/chat', ({ params, body }) => {
		chats.send(editable(params.id!).id, str(body.text, 'text'), typeof body.about === 'string' ? body.about : undefined)
		return chats.messages(params.id!)
	})
	app.on('POST', '/api/reviews/:id/chat/stop', ({ params }) => chats.stop(params.id!))
	app.on('POST', '/api/reviews/:id/chat/:message/remove', ({ params }) => {
		chats.remove(editable(params.id!).id, params.message!)
		return chats.messages(params.id!)
	})
	/** Claude calls this one, during an answer. */
	app.on('POST', '/api/reviews/:id/tools', async ({ params, body }) => (await chats.tool(editable(params.id!).id, body)) ?? NO_ANSWER)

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
			const pushed = await commitAndPush(paths, store, r.id)
			if (pushed.delivery?.pushedAt) void sendInPortal(paths, store, r.id, answerInPortal)
			return view(store.need(r.id))
		} finally {
			submitting = false
		}
	})
	/** Requests changes or approves in the portal: after a push that couldn't do it, or to try again. */
	app.on('POST', '/api/reviews/:id/portal/send', ({ params }) => {
		const r = editable(params.id!)
		if (!r.delivery?.pushedAt) throw new HttpError(409, 'Submit the review first')
		void sendInPortal(paths, store, r.id, answerInPortal)
		return view(store.need(r.id))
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
		await whoAmI()
		await lookUpOutcomes().catch(() => {})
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
			chats.stopAll()
		},
	}
}
