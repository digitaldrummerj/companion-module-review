// Runs a review step by step. Every step saves its result, so a stopped review continues where it was.
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BUILD_CHECKS, OLD_TEMPLATE, severityInfo } from '../shared/types.ts'
import type { AppSettings, CodeLocation, Finding, PlanUsage, PriorFinding, Review, RunStep, Scope } from '../shared/types.ts'
import { FOLLOW_UP_SCHEMA, MERGE_SCHEMA, PASS_SCHEMA, VERIFY_SCHEMA, applyMerge, applyVerdict, followUpPrompt, mergePrompt, passPrompt, readPassAnswer, verifyPrompt } from './ai.ts'
import type { AssignResult } from './assign.ts'
import type { FollowUpAnswer, MergeAnswer, ModuleContext, PassAnswer, VerifyAnswer } from './ai.ts'
import { basePackage } from './basepackage.ts'
import { buildModule, checkTemplate, findingsFromHits, readFacts, refineHits } from './checks.ts'
import type { BuildPlace, Hit, ScanHint } from './checks.ts'
import { PlanLimitError, askClaude } from './claude.ts'
import { Limiter, StoppedError, moduleGit } from './command.ts'
import { restoreFinding } from './edits.ts'
import { parseReview, splitBody } from './markdown.ts'
import { fetchVersions, lastApproved, newestVersion } from './portal.ts'
import type { PortalVersion } from './portal.ts'
import { baseline, changedFiles, checkoutModule, knownTagCommit, quote } from './repo.ts'
import { writeReviewFile } from './reviewfile.ts'
import { loadGroups, loadRules, loadSettings, resolveRules, ruleForCheck } from './rules.ts'
import { readJson, writeFileSafely } from './store.ts'
import type { ReviewStore } from './store.ts'
import { withTemplateSources } from './templates.ts'
import { fileNameFor, listReviewFiles, sameTag } from './tracker.ts'
import { assertModuleName, assertTag } from './workspace.ts'
import type { Paths } from './workspace.ts'

/** What later steps need from earlier ones. */
interface RunData {
	moduleDir: string
	hints: ScanHint[]
	changed?: string[]
	/** Review this one follows up on, relative to reviews/. */
	previousReview?: string
}

export interface RunnerOptions {
	paths: Paths
	store: ReviewStore
	settings: () => AppSettings
	onUsage?: (usage: PlanUsage) => void
	/** Port of this app's server, kept out of reach of the modules it builds. */
	appPort?: number
	/** Makes you the reviewer in the portal. */
	assign?: (module: string, signal: AbortSignal, onActivity: (text: string) => void) => Promise<AssignResult>
	/** For tests. */
	claudeCommand?: string
	versions?: (module: string) => Promise<PortalVersion[]>
	repoUrl?: (module: string) => string
	basePackage?: typeof basePackage
}

/** A step's message, and what it adds to the review. Both are saved together with "done". */
type StepResult = string | { message: string; save: (review: Review) => void }

/** For all reviews together. More would only wait for the plan, the disk and the processor. */
const CALLS = 12
const BUILDS = 4
const CALL_MINUTES = 20

/** Somebody else is the reviewer. */
class TakenError extends Error {}

const now = () => new Date().toISOString()

export class Runner {
	private readonly o: RunnerOptions
	private readonly active = new Map<string, AbortController>()
	/** The review that is being assigned to you. Never more than one: there is one browser. */
	private claiming: { id: string; controller: AbortController } | undefined
	/** Reviews that ran into the plan's limit, with the message about it. */
	private readonly limited = new Map<string, string>()
	private readonly calls = new Limiter(() => CALLS)
	private readonly builds = new Limiter(() => BUILDS)
	private pumping = false
	/** Nothing new starts while this is on. */
	private paused = false

	constructor(options: RunnerOptions) {
		this.o = options
		// Whatever was running when the app closed can be resumed.
		for (const r of options.store.all()) {
			if (r.runStatus !== 'running' && r.runStatus !== 'queued') continue
			options.store.update(r.id, (x) => {
				x.runStatus = 'stopped'
				x.runError = 'The app was closed during the review.'
				for (const s of x.steps) if (s.status === 'running') s.status = 'waiting'
			})
		}
	}

	/** assign: first makes you the reviewer in the portal. */
	start(input: { module: string; tag: string; scope: Scope; assign?: boolean }): Review {
		const module = assertModuleName(input.module.replace(/^companion-module-/, ''))
		const tag = assertTag(input.tag)
		const busy = this.o.store.all().find((r) => r.module === module && sameTag(r.tag, tag) && (r.runStatus === 'queued' || r.runStatus === 'running'))
		if (busy) return busy
		const at = now()
		const review: Review = {
			id: `${module}-${tag}-${at.slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}`,
			module,
			tag,
			previousTag: null,
			newModule: false,
			scope: input.scope,
			createdAt: at,
			updatedAt: at,
			runStatus: 'queued',
			steps: [...(input.assign ? [{ id: 'assign', label: ASSIGN, status: 'waiting' as const }] : []), { id: 'module', label: 'Get the module', status: 'waiting' }],
			warnings: [],
			findings: [],
			assumptions: [],
			fileName: fileNameFor(module, tag, at),
			lint: [],
		}
		this.o.store.add(review)
		this.pump()
		return this.o.store.need(review.id)
	}

	/** assigned: you made yourself the reviewer by hand. */
	resume(id: string, assigned = false): void {
		const r = this.o.store.need(id)
		if (r.runStatus !== 'stopped' && r.runStatus !== 'failed') return
		this.o.store.update(id, (x) => {
			x.runStatus = 'queued'
			x.runError = undefined
			if (assigned) for (const s of x.steps) if (s.id === 'assign') Object.assign(s, { status: 'done', message: 'You assigned yourself' })
			for (const s of x.steps) {
				if (s.status === 'failed' || s.status === 'running') {
					s.status = 'waiting'
					s.message = undefined
				}
			}
			for (const f of x.findings) if (f.verification === 'failed') f.verification = 'pending'
		})
		this.pump()
	}

	stop(id: string): void {
		const controller = this.claiming?.id === id ? this.claiming.controller : this.active.get(id)
		if (controller) controller.abort()
		else if (this.o.store.need(id).runStatus === 'queued') {
			this.o.store.update(id, (r) => {
				r.runStatus = 'stopped'
			})
		}
	}

	/** why: shown with the reviews that didn't start yet. */
	stopAll(why?: string): void {
		this.hold(why)
		this.claiming?.controller.abort()
		for (const c of this.active.values()) c.abort()
	}

	/** Every review that stopped or failed. Of a version with more than one only the newest, the one the list shows. */
	resumeAll(): void {
		const all = this.o.store.all().sort((a, b) => a.createdAt.localeCompare(b.createdAt))
		for (const r of all) if (all.findLast((x) => x.module === r.module && sameTag(x.tag, r.tag)) === r) this.resume(r.id)
	}

	/** For work that no review may run next to. Reviews that are started meanwhile wait for it. */
	async alone<T>(work: () => Promise<T>): Promise<T> {
		if (this.paused) throw new Error('This is already being done')
		if (this.active.size > 0) throw new Error('Wait until the running reviews are done, or stop them')
		this.paused = true
		try {
			return await work()
		} finally {
			this.paused = false
			this.pump()
		}
	}

	/** Takes back the reviews that didn't start yet. */
	private hold(why?: string): void {
		for (const r of this.o.store.all()) {
			if (r.runStatus !== 'queued' || r.id === this.claiming?.id) continue
			this.o.store.update(r.id, (x) => {
				x.runStatus = 'stopped'
				x.runError = why
			})
		}
	}

	/**
	 * Assigns the next waiting review to you. Runs ahead of the reviews themselves, so nobody else
	 * picks up a module that is still waiting for its turn here. A module that isn't yours isn't
	 * reviewed: the other reviewer would do the same work.
	 */
	private claim(): void {
		if (this.claiming || !this.o.assign) return
		const next = this.o.store
			.all()
			.filter((r) => r.runStatus === 'queued' && r.steps.some((s) => s.id === 'assign' && s.status === 'waiting'))
			.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
		if (!next) return
		const { id, module } = next
		const controller = new AbortController()
		this.claiming = { id, controller }
		const work = async (activity: (text: string) => void): Promise<StepResult> => {
			const a = await this.o.assign!(module, controller.signal, activity)
			if (a.outcome === 'assigned') return 'Assigned to you'
			if (a.outcome === 'already-yours') return 'Already yours'
			if (a.outcome === 'someone-else') throw new TakenError()
			throw new Error(a.problem ?? 'Claude gave no reason.')
		}
		void this.step(id, 'assign', work)
			.catch((e: Error) => {
				const limit = this.limited.get(id)
				this.limited.delete(id)
				// The list shows who reviews it. There is nothing here to keep.
				if (e instanceof TakenError) return this.o.store.discard(id)
				const stopped = controller.signal.aborted || e instanceof StoppedError || !!limit
				this.o.store.update(id, (r) => {
					r.runStatus = stopped ? 'stopped' : 'failed'
					r.runError = stopped ? limit : `You couldn't be made the reviewer in the portal. ${e.message}`
					if (stopped) for (const s of r.steps) if (s.id === 'assign') Object.assign(s, { status: 'waiting', message: undefined, activity: undefined })
				})
				if (limit) this.hold(limit)
			})
			.finally(() => {
				this.claiming = undefined
				this.pump()
			})
	}

	/** Starts waiting reviews, oldest first. Two versions of one module share a folder, so never both at once. */
	private pump(): void {
		if (this.pumping || this.paused) return
		this.pumping = true
		try {
			this.claim()
			const queued = this.o.store
				.all()
				.filter((r) => r.runStatus === 'queued' && !r.steps.some((s) => s.id === 'assign' && (s.status === 'waiting' || s.status === 'running')))
				.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
			for (const r of queued) {
				if (this.active.size >= Math.max(1, this.o.settings().parallelReviews)) break
				if ([...this.active.keys()].some((id) => this.o.store.get(id)?.module === r.module)) continue
				const controller = new AbortController()
				this.active.set(r.id, controller)
				this.o.store.update(r.id, (x) => {
					x.runStatus = 'running'
				})
				void this.run(r.id, controller.signal).finally(() => {
					this.active.delete(r.id)
					this.pump()
				})
			}
		} finally {
			this.pumping = false
		}
	}

	private async run(id: string, signal: AbortSignal): Promise<void> {
		const { store, paths } = this.o
		try {
			await this.steps(id, signal)
			const failed = store.need(id).steps.filter((s) => s.status === 'failed')
			if (failed.length > 0) throw new Error(failed.map((s) => `${s.label}: ${s.message}`).join('\n'))
			store.update(id, (r) => {
				r.runStatus = 'finished'
				r.runError = undefined
			})
			rmSync(join(paths.data, 'builds', id), { recursive: true, force: true })
			writeReviewFile(paths, store, id)
		} catch (e) {
			if (!store.get(id)) return
			const stopped = signal.aborted || e instanceof StoppedError
			const limit = this.limited.get(id)
			this.limited.delete(id)
			store.update(id, (r) => {
				r.runStatus = stopped || limit ? 'stopped' : 'failed'
				r.runError = stopped ? undefined : (limit ?? (e as Error).message)
				for (const s of r.steps) if (s.status === 'running') s.status = 'waiting'
			})
			// The others would only run into it too.
			if (limit && !stopped) this.hold(limit)
		}
	}

	private dataFile(id: string): string {
		return join(this.o.store.folder(id), 'run.json')
	}

	private async steps(id: string, signal: AbortSignal): Promise<void> {
		const { store, paths } = this.o
		const settings = this.o.settings()
		const options = { signal, env: { ...process.env, COMPANION_REVIEW_ROOT: paths.root, COMPANION_TEMPLATES_DIR: paths.templates } }
		const contextDir = join(store.folder(id), 'context')
		const place: BuildPlace = { dir: join(paths.data, 'builds', id), appPort: this.o.appPort }
		mkdirSync(contextDir, { recursive: true })

		// Always runs: the folder may be on another version since the last time.
		await this.step(
			id,
			'module',
			async () => {
				const { module, tag } = store.need(id)
				const versions = await (this.o.versions ?? fetchVersions)(module)
				const current = newestVersion(versions, tag)
				if (!current) throw new Error(`The portal has no version ${tag} of ${module}`)
				const previousTag = lastApproved(versions.filter((v) => !sameTag(v.gitTag, tag)))
				const seenEarlier = previousTag ? (this.reviewedCommit(module, previousTag) ?? this.savedCommit(module, previousTag) ?? (await knownTagCommit(paths.modules, module, previousTag))) : undefined
				// Saved before fetching, which overwrites the local tag.
				if (previousTag && seenEarlier) this.saveCommit(module, previousTag, seenEarlier)
				const moduleDir = await checkoutModule(paths.modules, module, tag, options, this.o.repoUrl?.(module))
				const { facts, hints, warnings } = await readFacts(paths.scripts, moduleDir, tag, options)
				const review = store.need(id)
				const data: RunData = { moduleDir, hints }
				if (review.facts && review.facts.reviewCommit !== facts.reviewCommit && review.steps.some((s) => s.id !== 'module' && s.status === 'done')) {
					throw new Error(`The maintainer changed ${tag} since this review started. Start a new review of it.`)
				}
				const from = previousTag ? await baseline(moduleDir, previousTag, seenEarlier) : undefined
				if (from && previousTag) this.saveCommit(module, previousTag, from.commit)
				if (from?.warning) warnings.push(from.warning)
				writeFileSync(join(contextDir, 'commits.txt'), await moduleGit(moduleDir, ['log', '--no-merges', '--format=%h %s%n%b', from ? `${from.commit}..HEAD` : 'HEAD'], options))
				if (from && review.scope !== 'module') {
					data.changed = await changedFiles(moduleDir, from.commit, 'HEAD')
					// Generated or packed files would drown the rest. They're named, so nobody takes them for unchanged.
					const leftOut = data.changed.filter((f) => f === 'yarn.lock' || /^\.yarn\/(cache|releases)\//.test(f))
					const code = leftOut.filter((f) => f !== 'yarn.lock')
					if (code.length > 0)
						warnings.push(`This release changes ${code.slice(0, 5).join(', ')}${code.length > 5 ? ` and ${code.length - 5} more` : ''}. No check reads these files, so look at them yourself.`)
					const diff = await moduleGit(
						moduleDir,
						['diff', '--no-ext-diff', '--no-textconv', `${from.commit}..HEAD`, '--', '.', ':(exclude)yarn.lock', ':(exclude).yarn/cache', ':(exclude).yarn/releases'],
						options,
					)
					writeFileSync(join(contextDir, 'changes.diff'), `${leftOut.length > 0 ? `Changed but not shown here: ${leftOut.join(', ')}\n\n` : ''}${diff}`)
				}
				const earlier = this.previousReview(
					review,
					versions.filter((v) => v.status === 'APPROVED'),
				)
				if (earlier) {
					data.previousReview = earlier.path
					writeFileSync(join(contextDir, 'previous-review.md'), earlier.text)
				}
				writeFileSafely(this.dataFile(id), JSON.stringify(data))
				const groups = loadGroups(paths.rules)
				store.update(id, (r) => {
					r.previousTag = previousTag
					r.newModule = previousTag === null
					r.facts = { ...facts, template: r.facts?.template, yarnrcTemplate: r.facts?.yarnrcTemplate }
					r.warnings = warnings
					if (current.status !== 'PENDING') r.warnings.push(`The portal shows ${tag} as ${current.status.toLowerCase()}, not as waiting for review.`)
					if (earlier) r.followUp ??= { file: earlier.path.split('/')[1]!, tag: earlier.tag, date: earlier.at.slice(0, 10), verdict: '❌ Changes Required', findings: [] }
					const plan: [string, string][] = [
						...(r.steps.some((s) => s.id === 'assign') ? [['assign', ASSIGN] as [string, string]] : []),
						['module', 'Get the module'],
						['template', 'Compare with the template'],
						['build', 'Build, lint and test'],
						...groups.map((g): [string, string] => [`pass:${g.id}`, g.title]),
						...(earlier ? [['follow-up', `Check the findings of ${earlier.tag}`] as [string, string]] : []),
						['merge', 'Merge findings about the same problem'],
						['verify', 'Second opinion on blocking findings'],
					]
					r.steps = plan.map(([stepId, label]) => r.steps.find((s) => s.id === stepId) ?? { id: stepId, label, status: 'waiting' })
				})
				return `${facts.language}, API ${facts.apiLevel}${data.changed ? `, ${data.changed.length} changed files since ${previousTag}` : ''}`
			},
			true,
		)

		const data = readJson<RunData>(this.dataFile(id))!
		const rulesNow = () => {
			const r = store.need(id)
			return resolveRules(loadRules(paths.rules), loadSettings(paths.rules), loadSettings(paths.rules, r.module), { facts: r.facts!, tag: r.tag, previousTag: r.previousTag, newModule: r.newModule })
		}

		await this.step(id, 'template', async () => {
			const r = store.need(id)
			const t = await checkTemplate(paths.scripts, data.moduleDir, r.tag, r.newModule, options)
			if (!['fresh', 'pinned', 'skipped'].includes(t.freshness)) {
				throw new Error(`${OLD_TEMPLATE}, so the comparison would be wrong. Update the templates and resume. ${t.freshnessMessage}`)
			}
			const hits = await refineHits(t.hits, data.moduleDir, t.templateDir, rulesNow())
			const found = await withTemplateSources(t)
			if (r.facts!.apiAmbiguous)
				hits.push({ check: 'API-AMBIGUOUS', severity: 'medium', file: 'package.json', message: 'No lockfile entry says which version of `@companion-module/base` is installed.' })
			return this.addHits('template', hits, rulesNow(), (x) => {
				x.facts = { ...x.facts!, template: found.template, yarnrcTemplate: found.yarnrcTemplate }
				x.warnings = [...new Set([...x.warnings, ...t.warnings, ...found.warnings])]
			})
		})

		await this.step(id, 'build', async (activity) => {
			if (!settings.runBuild) return 'Turned off in the settings'
			activity('Waiting for other builds')
			const b = await this.builds.run(() => buildModule(data.moduleDir, place, store.need(id).facts!, { ...options, timeoutMs: 15 * 60_000 }, activity), signal)
			const result = this.addHits('build', b.hits, rulesNow())
			return b.hits.length > 0 ? result : { ...result, message: `Passed: ${b.ran.map((c) => `yarn ${c}`).join(', ')}` }
		})

		const baseVersion = store.need(id).facts!.baseVersion
		const baseDir = await (this.o.basePackage ?? basePackage)(paths.data, baseVersion, options).catch((e: Error) => {
			if (signal.aborted) throw e
			store.update(id, (r) => {
				const text = `Claude couldn't look at the Companion base package ${baseVersion}: ${e.message}`
				if (!r.warnings.includes(text)) r.warnings.push(text)
			})
			return null
		})
		const context = (): ModuleContext => {
			const r = store.need(id)
			const dismissed = [...loadSettings(paths.rules).dismissed, ...loadSettings(paths.rules, r.module).dismissed]
			return {
				module: r.module,
				tag: r.tag,
				previousTag: r.previousTag,
				newModule: r.newModule,
				scope: r.scope,
				facts: r.facts!,
				moduleDir: data.moduleDir,
				baseDir,
				contextDir,
				rulesDir: paths.rules,
				dismissed,
			}
		}
		const ask = <T>(prompt: string, schema: object, name: string, activity: (text: string) => void) => {
			writeFileSync(join(contextDir, '..', `prompt-${name}.md`), prompt)
			return this.calls.run(
				() =>
					askClaude<T>({
						prompt,
						schema,
						cwd: data.moduleDir,
						extraDirs: [contextDir, store.need(id).facts!.template?.dir ?? paths.templates, ...(baseDir ? [baseDir] : [])],
						model: settings.model,
						effort: settings.effort,
						timeoutMs: CALL_MINUTES * 60_000,
						signal,
						onActivity: activity,
						onUsage: this.o.onUsage,
						command: this.o.claudeCommand,
					}),
				signal,
			)
		}

		const groups = loadGroups(paths.rules)
		const passes = groups.map((group) =>
			this.tryStep(id, `pass:${group.id}`, async (activity) => {
				const all = rulesNow().filter((x) => x.check !== 'script' && x.on)
				const rules = all.filter((x) => x.group === group.id)
				if (rules.length === 0) return 'No rules for this module'
				const ctx = context()
				const prompt = passPrompt(
					group,
					rules,
					all.filter((x) => x.group !== group.id),
					data.hints,
					ctx,
				)
				const answer = await this.twice(() => ask<PassAnswer>(prompt, PASS_SCHEMA, group.id, activity), signal)
				const result = readPassAnswer(answer, group, rules, ctx, data.changed)
				await this.addEvidence(id, data.moduleDir, result.findings)
				const open = result.findings.filter((f) => f.status === 'open').length
				const missed = result.coverage.filter((c) => c.result === 'not-reported').length
				return {
					message: `${count(open, 'finding')} from ${count(rules.length, 'rule')}${missed > 0 ? `; no answer for ${missed}` : ''}`,
					save: (r) => {
						r.findings.push(...result.findings)
						r.assumptions.push(...result.assumptions)
						r.warnings.push(...result.warnings)
						r.steps.find((s) => s.id === `pass:${group.id}`)!.rules = result.coverage
					},
				}
			}),
		)
		if (data.previousReview) {
			passes.push(
				this.tryStep(id, 'follow-up', async (activity) => {
					const answer = await this.twice(() => ask<FollowUpAnswer>(followUpPrompt(context(), store.need(id).followUp!.tag), FOLLOW_UP_SCHEMA, 'follow-up', activity), signal)
					writeFileSafely(join(store.folder(id), 'follow-up.json'), JSON.stringify(answer))
					const open = answer.findings.filter((f) => f.status === 'still-open').length
					return `${count(answer.findings.length, 'earlier finding')} checked, ${open} still open`
				}),
			)
		}
		await Promise.all(passes)
		signal.throwIfAborted()
		// A failed pass can be repeated on its own, so the rest only starts when all of them are in.
		if (store.need(id).steps.some((s) => s.status === 'failed')) return

		await this.step(id, 'merge', async (activity) => {
			if (data.previousReview) await this.carryOver(id, data)
			const found = store.need(id).findings.filter((f) => f.status === 'open' && f.source.kind !== 'script' && f.severity !== 'note')
			if (found.length < 2) return 'Nothing to merge'
			const answer = await this.twice(() => ask<MergeAnswer>(mergePrompt(found, rulesNow()), MERGE_SCHEMA, 'merge', activity), signal)
			const before = store.need(id)
			const trial = structuredClone(before)
			const changed = applyMerge(
				trial,
				found.map((f) => f.uid),
				answer,
			)
			const kept = trial.findings.filter((f) => changed.includes(f.uid))
			await this.addEvidence(id, data.moduleDir, kept)
			const merged = trial.findings.filter((f) => f.droppedBy === 'merge').length
			return {
				message: merged === 0 ? 'No doubles' : `${merged} of ${found.length} said the same as another`,
				save: (r) => {
					applyMerge(
						r,
						found.map((f) => f.uid),
						answer,
					)
					for (const f of r.findings) f.evidence = kept.find((k) => k.uid === f.uid)?.evidence ?? f.evidence
					for (const p of r.followUp?.findings ?? []) {
						p.findingUid = r.findings.find((f) => f.uid === p.findingUid)?.mergedInto ?? p.findingUid
					}
				},
			}
		})

		await this.step(id, 'verify', async (activity) => {
			const ctx = context()
			const rules = rulesNow()
			const pending = () => store.need(id).findings.filter((f) => f.status === 'open' && f.verification === 'pending')
			let total = 0
			let done = 0
			const check = async (f: Finding) => {
				const rule = rules.find((r) => r.id === f.ruleId)
				const answer = await this.twice(() => ask<VerifyAnswer>(verifyPrompt(f, rule, ctx), VERIFY_SCHEMA, `verify-${f.uid.slice(0, 8)}`, () => {}), signal)
				const next = structuredClone(f)
				applyVerdict(next, answer, rule)
				next.evidence = []
				await this.addEvidence(id, data.moduleDir, [next])
				store.update(id, (r) => {
					const current = r.findings.find((x) => x.uid === f.uid)
					// The reviewer may have changed or dropped it meanwhile. Their decision wins.
					if (!current || current.status !== 'open' || current.verification !== 'pending') return
					if (current.original) Object.assign(current, { verification: next.verification, verificationReason: next.verificationReason })
					else Object.assign(current, next)
					// What was merged into a refuted finding may still be right. It comes back and gets its own check.
					if (next.verification === 'refuted') {
						for (const x of r.findings.filter((y) => y.mergedInto === f.uid && y.droppedBy === 'merge')) {
							restoreFinding(r, x.uid)
							x.verification = severityInfo(x.severity).blocking ? 'pending' : 'not-needed'
						}
					}
					if (answer.assumptions.length === 0) return
					// The second check looked at the same question with fresh eyes, so its assumptions replace the first ones.
					for (const a of r.assumptions) a.findings = a.findings.filter((uid) => uid !== f.uid)
					r.assumptions = r.assumptions.filter((a) => a.findings.length > 0)
					for (const a of answer.assumptions) r.assumptions.push({ uid: randomUUID(), text: a.text, basedOn: a.basedOn, findings: [f.uid] })
				})
				activity(`${++done} of ${total} checked`)
			}
			// More than one round only when a refuted finding brings back others.
			for (let list = pending(); list.length > 0; list = pending()) {
				total += list.length
				const results = await Promise.allSettled(list.map(check))
				const problem = results.find((x) => x.status === 'rejected')
				if (problem) throw problem.reason
			}
			const after = store.need(id).findings
			const refuted = after.filter((f) => f.droppedBy === 'verifier').length
			const uncertain = after.filter((f) => f.status === 'open' && f.verification === 'uncertain').length
			return total === 0 ? 'Nothing to check' : `${total} checked, ${refuted} dropped${uncertain > 0 ? `, ${uncertain} need your check` : ''}`
		})
	}

	// ── Steps ──────────────────────────────────────────────────────────────────

	private setStep(id: string, step: string, change: Partial<RunStep>): void {
		this.o.store.update(id, (r) => {
			const s = r.steps.find((x) => x.id === step)
			if (s) Object.assign(s, change)
		})
	}

	/** Runs a step, unless an earlier run finished it. */
	private async step(id: string, step: string, work: (activity: (text: string) => void) => Promise<StepResult>, always = false): Promise<void> {
		if (!always && this.o.store.need(id).steps.find((s) => s.id === step)?.status === 'done') return
		this.setStep(id, step, { status: 'running', startedAt: now(), finishedAt: undefined, message: undefined, activity: undefined })
		try {
			const result = await work((activity) => this.setStep(id, step, { activity }))
			this.o.store.update(id, (r) => {
				if (typeof result !== 'string') result.save(r)
				const s = r.steps.find((x) => x.id === step)
				if (s)
					Object.assign(s, {
						status: 'done',
						finishedAt: now(),
						message: typeof result === 'string' ? result : result.message,
						activity: undefined,
					})
			})
		} catch (e) {
			if (e instanceof PlanLimitError) this.limited.set(id, e.message)
			if (!(e instanceof StoppedError)) this.setStep(id, step, { status: 'failed', finishedAt: now(), message: (e as Error).message, activity: undefined })
			throw e
		}
	}

	/** Like step, but the steps next to it go on when this one fails. */
	private async tryStep(id: string, step: string, work: (activity: (text: string) => void) => Promise<StepResult>): Promise<void> {
		try {
			await this.step(id, step, work)
		} catch (e) {
			if (e instanceof StoppedError) return
		}
	}

	/** One more try for a call that went wrong. A reached plan limit or a stop isn't repeated. */
	private async twice<T>(call: () => Promise<T>, signal: AbortSignal): Promise<T> {
		try {
			return await call()
		} catch (e) {
			if (signal.aborted || e instanceof StoppedError || e instanceof PlanLimitError) throw e
			return call()
		}
	}

	private addHits(step: 'template' | 'build', hits: Hit[], rules: ReturnType<typeof resolveRules>, also?: (r: Review) => void): Exclude<StepResult, string> {
		const { findings, unknown, off } = findingsFromHits(hits, rules)
		const skipped = [...new Set(off.map((h) => ruleForCheck(rules, h.check, h.file)!.id))]
		return {
			message: `${count(findings.length, 'finding')}${skipped.length > 0 ? `; turned off: ${skipped.join(', ')}` : ''}`,
			save: (r) => {
				also?.(r)
				r.findings.push(...findings)
				for (const h of unknown) r.warnings.push(`No rule covers the result ${h.check} for ${h.file || 'the module'}: ${h.message}`)
				r.steps.find((s) => s.id === step)!.rules = rules
					.filter((x) => x.check === 'script' && x.on && x.from.some((f) => (BUILD_CHECKS.includes(f.check) ? 'build' : 'template') === step))
					.map((x) => ({ ruleId: x.id, result: findings.some((f) => f.ruleId === x.id) ? 'violated' : 'ok' }))
			},
		}
	}

	private async addEvidence(id: string, dir: string, findings: Finding[]): Promise<void> {
		const commit = this.o.store.need(id).facts!.reviewCommit ?? 'HEAD'
		for (const f of findings) {
			const quotes = await Promise.all(f.locations.slice(0, 4).map((l) => quote(dir, commit, l)))
			f.evidence = quotes.filter((q) => q !== undefined)
			if (f.status === 'open' && f.locations.length > 0 && f.evidence.length === 0 && severityInfo(f.severity).blocking) {
				f.verificationReason = "The lines it points at don't exist in this version."
				if (f.verification !== 'pending') f.verification = 'uncertain'
			}
		}
	}

	// ── Earlier reviews ────────────────────────────────────────────────────────

	/** The commit this app reviewed for a version. */
	private reviewedCommit(module: string, tag: string): string | undefined {
		return (
			this.o.store
				.all()
				.filter((r) => r.module === module && sameTag(r.tag, tag) && r.facts?.reviewCommit)
				.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.facts?.reviewCommit ?? undefined
		)
	}

	/** Where a published tag pointed when the app first used it. Never changed afterwards. */
	private savedCommit(module: string, tag: string): string | undefined {
		return readJson<Record<string, string>>(this.tagsFile(module))?.[tag]
	}

	private saveCommit(module: string, tag: string, commit: string): void {
		const saved = readJson<Record<string, string>>(this.tagsFile(module)) ?? {}
		if (saved[tag]) return
		writeFileSafely(this.tagsFile(module), JSON.stringify({ ...saved, [tag]: commit }, null, '\t'))
	}

	private tagsFile(module: string): string {
		return join(this.o.paths.data, 'tags', `${module}.json`)
	}

	/** The last review of this module, if it asked for changes and nothing was published since. */
	private previousReview(review: Review, approved: PortalVersion[]) {
		const { paths } = this.o
		const file = listReviewFiles(paths.reviews).find((f) => f.module === review.module && f.at < review.createdAt && !f.path.endsWith(`/${review.fileName}`))
		if (!file || approved.some((v) => sameTag(v.gitTag, file.tag) || Date.parse(v.createdAt) > Date.parse(file.at))) return undefined
		const full = join(paths.reviews, file.path)
		if (!existsSync(full)) return undefined
		const text = readFileSync(full, 'utf8')
		return parseReview(text).approved ? undefined : { ...file, text }
	}

	/** What became of the earlier findings. Adds the ones that are still open and that no pass reported again. */
	private async carryOver(id: string, data: RunData): Promise<void> {
		const { store, paths } = this.o
		const answer = readJson<FollowUpAnswer>(join(store.folder(id), 'follow-up.json'))
		const review = store.need(id)
		if (!answer || !review.followUp || review.followUp.findings.length > 0) return
		const before = parseReview(readFileSync(join(paths.reviews, data.previousReview!), 'utf8'))
		const add: Finding[] = []
		const open = review.findings.filter((f) => f.status === 'open')
		// Goes through the earlier findings, not through the answer, so one the answer forgot isn't lost.
		const prior = before.findings
			.filter((f) => before.ids.has(f.uid))
			.map((old): PriorFinding => {
				const oldId = before.ids.get(old.uid)!
				const parts = splitBody(old.body ?? '')
				const a = answer.findings.find((x) => x.id.trim() === oldId)
				const entry: PriorFinding = { id: oldId, title: old.title, status: a?.status ?? 'cannot-tell', explanation: a?.explanation ?? 'The check gave no answer for it.' }
				if (parts.scripted) {
					// The scripts are certain, so they decide about what they check.
					const same = open.find((f) => f.source.kind === 'script' && f.locations.some((l) => parts.files.includes(l.file)))
					return same
						? { ...entry, status: 'still-open', explanation: 'The scripted check still reports it.', findingUid: same.uid }
						: { ...entry, status: 'fixed', explanation: 'The scripted check no longer reports it.' }
				}
				const blocking = severityInfo(old.severity).blocking
				if (a ? a.status !== 'still-open' : !blocking) return entry
				const same = a && open.find((f) => overlaps(f.locations, a.locations, 10))
				if (same) return { ...entry, findingUid: same.uid }
				const f: Finding = {
					uid: randomUUID(),
					ruleId: 'open/unlisted',
					severity: old.severity,
					title: old.title,
					whatGoesWrong: parts.whatGoesWrong,
					whyItHappens: parts.whyItHappens,
					howToFix: parts.howToFix,
					confirmBy: '',
					locations: a?.locations ?? [],
					evidence: [],
					source: { kind: 'follow-up', detail: oldId },
					verification: !blocking ? 'not-needed' : a ? 'pending' : 'uncertain',
					...(a ? {} : { verificationReason: 'The follow-up check gave no answer for this earlier finding.' }),
					status: 'open',
				}
				add.push(f)
				return { ...entry, findingUid: f.uid }
			})
		const known = new Set(before.ids.values())
		const extra = answer.findings.filter((x) => !known.has(x.id.trim())).map((x) => x.id)
		await this.addEvidence(id, data.moduleDir, add)
		store.update(id, (r) => {
			r.findings.push(...add)
			r.followUp!.findings = prior
			if (extra.length > 0) r.warnings.push(`The follow-up check named findings the earlier review doesn't have: ${extra.join(', ')}`)
		})
	}
}

const ASSIGN = 'Assign you in the portal'
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`

export function overlaps(a: CodeLocation[], b: CodeLocation[], slack: number): boolean {
	return a.some((x) => b.some((y) => x.file === y.file && x.line !== undefined && y.line !== undefined && x.line <= (y.endLine ?? y.line) + slack && y.line <= (x.endLine ?? x.line) + slack))
}
