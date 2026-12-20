import assert from 'node:assert/strict'
import { existsSync, lstatSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { applyMerge } from '../src/engine/ai.ts'
import type { AssignResult } from '../src/engine/assign.ts'
import { PlanLimitError } from '../src/engine/claude.ts'
import type { PortalVersion } from '../src/engine/portal.ts'
import { baseline, checkoutModule, knownTagCommit, quote } from '../src/engine/repo.ts'
import { Runner } from '../src/engine/runner.ts'
import { ReviewStore } from '../src/engine/store.ts'
import { DEFAULT_SETTINGS } from '../src/shared/types.ts'
import type { Finding, Review } from '../src/shared/types.ts'
import { canRunChecks, finding, review, sh, tempWorkspace, write } from './helpers.ts'
import { templateLinks } from '../src/shared/templatelinks.ts'

process.env.COMPANION_SKIP_TEMPLATE_FRESHNESS = '1'

const version = (gitTag: string, status: string, day: number): PortalVersion => ({ gitTag, status, published: status === 'APPROVED', buildLogUrl: null, createdAt: `2026-12-0${day}T00:00:00.000Z` })

function moduleRepo(dir: string): string {
	const repo = join(dir, 'origin')
	write(repo, {
		'package.json': JSON.stringify({ name: 'acme-box', version: '1.0.0', dependencies: { '@companion-module/base': '~2.1.3' } }),
		'companion/manifest.json': '{"id":"acme-box"}',
		'companion/HELP.md': '# Acme\n',
		'src/main.ts': 'export default class A {\n\tasync destroy() {\n\t\tthis.socket?.destroy()\n\t}\n}\n',
		'src/old.ts': 'setInterval(() => {}, 1)\n',
		'tsconfig.json': '{}',
	})
	sh(dir, 'init', '-q', '-b', 'main', repo)
	sh(repo, 'add', '-A')
	sh(repo, 'commit', '-qm', 'first')
	sh(repo, 'tag', 'v1.0.0')
	write(repo, { 'src/main.ts': 'export default class A {\n\tasync init() {\n\t\tthis.poll = setInterval(() => {}, 1000)\n\t}\n\tasync destroy() {\n\t\tthis.socket?.destroy()\n\t}\n}\n' })
	sh(repo, 'commit', '-qam', 'poll the device')
	sh(repo, 'tag', 'v1.1.0')
	return repo
}

const ANSWER = `
const leak = { ruleId: 'lifecycle/destroy-stops-everything', severity: 'low', title: 'Deleted connections keep polling', classification: 'new',
	locations: [{ file: 'src/main.ts', line: 5, endLine: 7 }], whatGoesWrong: 'w', whyItHappens: 'y', howToFix: 'f', confirmBy: 'c', assumptions: [{ text: 'Companion waits', basedOn: 'nothing' }] }
export async function answer(kind, prompt) {
	if (kind === 'Connection') return { findings: [leak, { ...leak, title: 'Wrong claim' }, { ...leak, title: 'Old problem', locations: [{ file: 'src/old.ts', line: 1, endLine: 1 }] }] }
	if (kind === 'Behaviour') return { findings: [{ ...leak, ruleId: 'made/up', severity: 'medium', title: 'Something else', assumptions: [] }] }
	if (kind === 'merge') {
		const n = (title) => Number(new RegExp('^## (\\\\d+)\\\\. ' + title, 'm').exec(prompt)[1])
		return { groups: [{ keep: n('Deleted connections'), drop: [n('Something else')] }, { keep: 99, drop: [1] }] }
	}
	if (kind === 'verify') return { verdict: prompt.includes('Wrong claim') ? 'refuted' : 'confirmed', severity: 'high', locations: [{ file: 'src/main.ts', line: 5, endLine: 7 }], confirmBy: 'look', reason: 'checked', assumptions: [{ text: 'Companion waits for destroy', basedOn: 'nothing' }] }
	return {}
}`

const until = async (store: ReviewStore, id: string, done: (r: Review) => boolean): Promise<Review> => {
	const deadline = Date.now() + 120_000
	while (!done(store.need(id))) {
		if (Date.now() > deadline) throw new Error(`Timed out: ${JSON.stringify(store.need(id).steps)}`)
		await new Promise((r) => setTimeout(r, 50))
	}
	return store.need(id)
}
const ended = (r: Review) => r.runStatus !== 'running' && r.runStatus !== 'queued'

function setUp(answer: string, versions: PortalVersion[] = [version('v1.0.0', 'APPROVED', 1), version('v1.1.0', 'PENDING', 5)]) {
	const ws = tempWorkspace()
	const origin = moduleRepo(ws.dir)
	write(ws.dir, { 'fake/answer.mjs': answer, 'fake/calls.log': '' })
	process.env.FAKE_CLAUDE_DIR = join(ws.dir, 'fake')
	const open = () => {
		const store = new ReviewStore(ws.paths.data)
		const runner = new Runner({
			paths: ws.paths,
			store,
			settings: () => ({ ...DEFAULT_SETTINGS, parallelReviews: 1, runBuild: false }),
			claudeCommand: join(import.meta.dirname, 'fixtures/fake-claude.mjs'),
			versions: async () => versions,
			repoUrl: () => origin,
			basePackage: async () => null,
		})
		return { store, runner }
	}
	const calls = () => readFileSync(join(ws.dir, 'fake/calls.log'), 'utf8').trim().split('\n').filter(Boolean)
	return { ...ws, origin, open, calls }
}

test('a whole review: checks, AI passes, second opinion, file and tracker row', { skip: !canRunChecks, timeout: 180_000 }, async () => {
	const w = setUp(ANSWER)
	try {
		const { store, runner } = w.open()
		const { id } = runner.start({ module: 'acme-box', tag: 'v1.1.0', scope: 'tag' })
		const r = await until(store, id, ended)
		assert.equal(r.runStatus, 'finished', r.runError)
		assert.equal(r.previousTag, 'v1.0.0')

		const by = (title: string) => r.findings.find((f) => f.title === title)!
		const leak = by('Deleted connections keep polling')
		assert.equal(leak.severity, 'high', "the rule's severity counts, not the AI's")
		assert.equal(leak.verification, 'verified')
		assert.equal(leak.evidence[0]!.code, '\tasync destroy() {\n\t\tthis.socket?.destroy()\n\t}', 'quoted from the file')
		assert.equal(by('Wrong claim').droppedBy, 'verifier')
		assert.deepEqual(
			r.assumptions.filter((a) => a.findings.includes(leak.uid)).map((a) => a.text),
			['Companion waits for destroy'],
			'said once, not twice',
		)
		assert.equal(by('Old problem').droppedBy, 'engine')
		assert.equal(by('Something else').ruleId, 'open/unlisted')
		assert.deepEqual([by('Something else').droppedBy, by('Something else').dropReason], ['merge', 'Same problem as "Deleted connections keep polling"'])
		assert.ok(r.findings.some((f) => f.ruleId === 'template/required-files' && f.status === 'open'))
		assert.match(r.facts!.template!.source!.repo, /^https:\/\/github\.com\/bitfocus\/companion-module-template-(js|ts)$/)
		for (const f of r.findings.filter((x) => x.status === 'open' && (x.ruleId.startsWith('template/') || x.ruleId.startsWith('package/')))) {
			assert.ok(templateLinks(f, r.facts).length > 0, `no link to the template: ${f.title}`)
		}
		assert.ok(!r.warnings.some((w) => w.includes('no links to the template')), r.warnings.join('\n'))
		assert.ok(
			r.findings.some((f) => f.ruleId === 'package/version'),
			'package.json still says 1.0.0',
		)
		assert.equal(w.calls().filter((c) => c === 'verify').length, 2)

		const md = readFileSync(join(w.paths.reviews, 'acme-box', r.fileName), 'utf8')
		assert.match(md, /Deleted connections keep polling/)
		assert.match(md, /- \*\*Template:\*\* \[`[^`]+`\]\(https:\/\/github\.com\/bitfocus\/companion-module-template-\w+\/blob\/[0-9a-f]{40}\//)
		assert.ok(!md.includes('Wrong claim') && !md.includes(w.dir), 'no dropped findings and no local folders')
		assert.deepEqual(r.lint, [])
		assert.match(readFileSync(w.paths.tracker, 'utf8'), /\| ✅ \| other-module .*\n\| ⬜ \| acme-box \| v1\.1\.0 \|/)
	} finally {
		w.remove()
	}
})

test('a review that failed or was closed goes on where it stopped', { skip: !canRunChecks, timeout: 180_000 }, async () => {
	const w = setUp(ANSWER.replace("if (kind === 'Behaviour') return", "if (kind === 'Behaviour') return { error: 'Claude usage limit reached' }; if (false) return"))
	try {
		const first = w.open()
		const { id } = first.runner.start({ module: 'acme-box', tag: 'v1.1.0', scope: 'tag' })
		const next = first.runner.start({ module: 'next-box', tag: 'v1.1.0', scope: 'tag' })
		const failed = await until(first.store, id, ended)
		assert.equal(failed.runStatus, 'stopped')
		assert.match(failed.runError!, /plan's limit is reached/)
		const held = first.store.need(next.id)
		assert.deepEqual([held.runStatus, held.runError], ['stopped', failed.runError], 'the next one would only run into the limit too')
		assert.ok(!existsSync(join(w.paths.reviews, 'acme-box')), 'no file for an unfinished review')
		const before = w.calls()
		assert.equal(before.filter((c) => c === 'Behaviour').length, 1, 'a reached limit is not tried again')

		// The app is closed in the middle of something and opened again.
		first.store.update(id, (r) => {
			r.runStatus = 'running'
		})
		writeFileSync(join(w.dir, 'fake/answer2.mjs'), ANSWER)
		const second = w.open()
		assert.equal(second.store.need(id).runStatus, 'stopped')
		second.runner.resume(id)
		const r = await until(second.store, id, ended)
		assert.equal(r.runStatus, 'finished', r.runError)
		const after = w.calls().slice(before.length)
		assert.ok(!after.includes('Connection'), 'finished passes are not repeated')
		assert.equal(after.filter((c) => c === 'Behaviour').length, 1)
		assert.equal(r.findings.filter((f) => f.title === 'Deleted connections keep polling').length, 1, 'no doubled findings')
	} finally {
		w.remove()
	}
})

/** Reviews that end right after they were assigned, because the portal doesn't know the version. */
function assignOnly(assign: (module: string, signal: AbortSignal) => Promise<AssignResult>) {
	const w = tempWorkspace()
	const store = new ReviewStore(w.paths.data)
	const runner = new Runner({ paths: w.paths, store, settings: () => DEFAULT_SETTINGS, versions: async () => [], assign })
	const start = (module: string) => runner.start({ module, tag: 'v1.0.0', scope: 'tag', assign: true }).id
	const step = (id: string) => store.need(id).steps.find((s) => s.id === 'assign')!
	return { ...w, store, runner, start, step }
}
const result = (outcome: AssignResult['outcome'], reviewer: string | null = null, problem: string | null = null): AssignResult => ({ outcome, reviewer, problem })

test('each review is assigned first, one at a time, and without that nothing is reviewed', async () => {
	let open = 0
	const order: string[] = []
	const w = assignOnly(async (module) => {
		order.push(module)
		assert.equal(++open, 1, 'one browser')
		await new Promise((r) => setTimeout(r, 20))
		open--
		return module === 'b-box' ? result('someone-else', 'jdoe') : module === 'c-box' ? result('failed', null, 'The browser is closed.') : result('assigned', 'me')
	})
	try {
		const [a, b, c] = ['a-box', 'b-box', 'c-box'].map(w.start) as [string, string, string]
		await Promise.all([a, c].map((id) => until(w.store, id, ended)))
		assert.deepEqual(order, ['a-box', 'b-box', 'c-box'])
		assert.deepEqual([w.step(a).status, w.step(a).message], ['done', 'Assigned to you'])
		assert.match(w.store.need(a).runError!, /no version/, 'assigned, then reviewed')
		assert.equal(w.store.get(b), undefined, 'somebody else reviews it, so there is nothing to keep')
		assert.deepEqual([w.store.need(c).runStatus, w.step(c).status, w.store.need(c).steps[1]!.status], ['failed', 'failed', 'waiting'], 'not reviewed')
		assert.match(w.store.need(c).runError!, /couldn't be made the reviewer in the portal\. The browser is closed/)
		// You assigned yourself by hand.
		w.runner.resume(c, true)
		assert.match((await until(w.store, c, ended)).runError!, /no version/)
		assert.equal(order.length, 3)
	} finally {
		w.remove()
	}
})

test('ten reviews run at the same time, the rest waits, and all are assigned ahead', async () => {
	const w = tempWorkspace()
	let finish = () => {}
	const gate = new Promise<void>((r) => (finish = r))
	const assigned: string[] = []
	const store = new ReviewStore(w.paths.data)
	const runner = new Runner({
		paths: w.paths,
		store,
		settings: () => DEFAULT_SETTINGS,
		versions: async () => (await gate, []),
		assign: async (module) => (assigned.push(module), result('assigned', 'me')),
	})
	const states = () => store.all().map((r) => r.runStatus)
	try {
		for (let i = 0; i < 12; i++) runner.start({ module: `box-${i}`, tag: 'v1.0.0', scope: 'tag', assign: true })
		while (assigned.length < 12 || states().filter((s) => s === 'running').length < 10) await new Promise((r) => setTimeout(r, 10))
		await new Promise((r) => setTimeout(r, 50))
		assert.deepEqual([states().filter((s) => s === 'running').length, states().filter((s) => s === 'queued').length], [10, 2])
		finish()
		while (states().some((s) => s !== 'failed')) await new Promise((r) => setTimeout(r, 10))
	} finally {
		w.remove()
	}
})

test('stopping all, the plan limit while assigning, and resuming all', async () => {
	let mode: 'wait' | 'limit' | 'ok' = 'wait'
	const w = assignOnly(async (_module, signal) => {
		if (mode === 'limit') throw new PlanLimitError("Your Claude plan's limit is reached.")
		if (mode === 'wait') await new Promise((_r, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))))
		return result('assigned', 'me')
	})
	const state = (id: string) => [w.store.need(id).runStatus, w.step(id).status, w.store.need(id).runError]
	try {
		const ids = ['a-box', 'b-box', 'c-box'].map(w.start)
		w.runner.stopAll()
		for (const id of ids) {
			await until(w.store, id, ended)
			assert.deepEqual(state(id), ['stopped', 'waiting', undefined])
		}
		mode = 'limit'
		w.runner.resumeAll()
		for (const id of ids) {
			await until(w.store, id, ended)
			assert.deepEqual(state(id), ['stopped', 'waiting', "Your Claude plan's limit is reached."])
		}
		mode = 'ok'
		w.runner.resumeAll()
		for (const id of ids) {
			assert.match((await until(w.store, id, ended)).runError!, /no version/)
			assert.equal(w.step(id).status, 'done')
		}
		// Something that went wrong for all of them, like old templates or no network.
		w.runner.resumeAll()
		assert.ok(ids.every((id) => !ended(w.store.need(id))))
		for (const id of ids) await until(w.store, id, ended)
	} finally {
		w.remove()
	}
})

test('resuming all takes the newest review of a version, and nothing starts during an update', async () => {
	const w = assignOnly(async () => result('assigned', 'me'))
	const old = review({ id: 'old', runStatus: 'failed', createdAt: '2026-12-01T10:00:00.000Z' })
	try {
		w.store.add(old)
		w.store.add({ ...old, id: 'new', createdAt: '2026-12-02T10:00:00.000Z' })
		let finish = () => {}
		const update = w.runner.alone(() => new Promise<void>((r) => (finish = r)))
		w.runner.resumeAll()
		assert.deepEqual([w.store.need('old').runStatus, w.store.need('new').runStatus], ['failed', 'queued'])
		await assert.rejects(
			w.runner.alone(async () => {}),
			/already/,
		)
		finish()
		await update
		assert.equal(w.store.need('new').runStatus, 'running')
		await assert.rejects(
			w.runner.alone(async () => {}),
			/running reviews/,
		)
		await until(w.store, 'new', ended)
	} finally {
		w.remove()
	}
})

test("a review doesn't go on when the maintainer moved the version meanwhile", { skip: !canRunChecks, timeout: 180_000 }, async () => {
	const w = setUp("export const answer = async () => ({ error: 'broken' })")
	try {
		const { store, runner } = w.open()
		const { id } = runner.start({ module: 'acme-box', tag: 'v1.1.0', scope: 'tag' })
		await until(store, id, ended)
		write(w.origin, { 'src/extra.ts': 'export {}\n' })
		sh(w.origin, 'add', '-A')
		sh(w.origin, 'commit', '-qm', 'more')
		sh(w.origin, 'tag', '-f', 'v1.1.0')
		runner.resume(id)
		const r = await until(store, id, ended)
		assert.equal(r.runStatus, 'failed')
		assert.match(r.runError!, /changed v1\.1\.0 since this review started/)
	} finally {
		w.remove()
	}
})

test('what was merged into a refuted finding comes back and gets its own check', { skip: !canRunChecks, timeout: 180_000 }, async () => {
	const w = setUp(`
const f = { ruleId: 'lifecycle/destroy-stops-everything', severity: 'high', title: 'Kept', classification: 'new', locations: [{ file: 'src/main.ts', line: 5, endLine: 7 }], whatGoesWrong: 'w', whyItHappens: 'y', howToFix: 'f', confirmBy: 'c', assumptions: [] }
export async function answer(kind, prompt) {
	if (kind === 'Connection') return { findings: [f, { ...f, title: 'Folded in' }] }
	if (kind === 'merge') return { groups: [{ keep: 1, drop: [2] }] }
	if (kind === 'verify') return { verdict: prompt.includes('Title: Kept') ? 'refuted' : 'confirmed', severity: 'high', locations: [], confirmBy: 'c', reason: 'r', assumptions: [] }
	return {}
}`)
	try {
		const { store, runner } = w.open()
		const { id } = runner.start({ module: 'acme-box', tag: 'v1.1.0', scope: 'tag' })
		const r = await until(store, id, ended)
		assert.equal(r.runStatus, 'finished', r.runError)
		const state = (title: string) => {
			const f = r.findings.find((x) => x.title === title)!
			return [f.status, f.verification]
		}
		assert.deepEqual(
			[state('Kept'), state('Folded in')],
			[
				['dropped', 'refuted'],
				['open', 'verified'],
			],
		)
	} finally {
		w.remove()
	}
})

test('a follow-up checks the earlier findings', { skip: !canRunChecks, timeout: 180_000 }, async () => {
	const w = setUp(`
export async function answer(kind) {
	if (kind === 'follow-up') return { findings: [
		{ id: 'H1', title: 'Gone', status: 'fixed', explanation: 'The code was removed.', locations: [] },
		{ id: 'H2', title: 'Still there', status: 'still-open', explanation: 'Unchanged.', locations: [{ file: 'src/main.ts', line: 3, endLine: 3 }] } ] }
	if (kind === 'verify') return { verdict: 'uncertain', severity: 'high', locations: [], confirmBy: 'ask', reason: 'depends', assumptions: [] }
	return {}
}`)
	try {
		write(w.paths.reviews, {
			'acme-box/review-acme-box-v1.0.1-20261201-100000.md':
				'# Review\n\n## Verdict: ❌ Changes Required\n\n## 🟠 High\n\n### H1: Gone\n\n**What goes wrong:** a\n\n### H2: Still there\n\n- **Source:** 🔎 x\n\n**What goes wrong:** The old text.\n\n**Fix:** do it\n\n### H3: Forgotten\n\n**What goes wrong:** c\n',
		})
		const { store, runner } = w.open()
		const { id } = runner.start({ module: 'acme-box', tag: 'v1.1.0', scope: 'tag' })
		const r = await until(store, id, ended)
		assert.equal(r.runStatus, 'finished', r.runError)
		const carried = r.findings.find((f) => f.title === 'Still there')!
		assert.deepEqual([carried.severity, carried.whatGoesWrong, carried.howToFix, carried.verification], ['high', 'The old text.', 'do it', 'uncertain'])
		assert.equal(carried.evidence[0]!.line, 3)
		const forgotten = r.findings.find((f) => f.title === 'Forgotten')!
		assert.deepEqual([forgotten.status, forgotten.verification], ['open', 'uncertain'], 'an earlier blocking finding without an answer stays')
		const md = readFileSync(join(w.paths.reviews, 'acme-box', r.fileName), 'utf8')
		assert.match(md, /follow-up to the v1\.0\.1 review/)
		assert.match(md, /- H1: fixed\. The code was removed\./)
		assert.match(md, /- H2: still open \(now H1\)\. Unchanged\./)
		assert.match(md, /needs your check/)
	} finally {
		w.remove()
	}
})

test("a module can't point at files outside its folder", async () => {
	const w = tempWorkspace()
	try {
		const repo = join(w.dir, 'origin')
		write(w.dir, { 'secret.txt': 'private' })
		write(repo, { 'package.json': '{}' })
		sh(w.dir, 'init', '-q', '-b', 'main', repo)
		symlinkSync(join(w.dir, 'secret.txt'), join(repo, '.nvmrc'))
		sh(repo, 'add', '-A')
		sh(repo, 'commit', '-qm', 'x')
		sh(repo, 'tag', 'v1.0.0')
		const dir = await checkoutModule(w.paths.modules, 'acme-box', 'v1.0.0', {}, repo)
		const file = join(dir, '.nvmrc')
		assert.ok(!lstatSync(file).isSymbolicLink())
		assert.ok(!readFileSync(file, 'utf8').includes('private'))
		assert.equal(await quote(dir, 'HEAD', { file: '../../secret.txt', line: 1 }), undefined)
	} finally {
		w.remove()
	}
})

test('a published tag that was moved is noticed, and the comparison uses the earlier commit', async () => {
	const w = tempWorkspace()
	try {
		const repo = moduleRepo(w.dir)
		const published = sh(repo, 'rev-parse', 'v1.0.0').trim()
		await checkoutModule(w.paths.modules, 'acme-box', 'v1.0.0', {}, repo)
		sh(repo, 'tag', '-f', 'v1.0.0', 'v1.1.0')
		const seen = await knownTagCommit(w.paths.modules, 'acme-box', 'v1.0.0')
		const dir = await checkoutModule(w.paths.modules, 'acme-box', 'v1.1.0', {}, repo)
		const b = await baseline(dir, 'v1.0.0', seen)
		assert.equal(b.commit, published)
		assert.match(b.warning!, /was moved/)
		assert.equal((await baseline(dir, 'v1.1.0', undefined)).warning, undefined)
	} finally {
		w.remove()
	}
})

test('merging keeps every place and assumption, and ignores answers that make no sense', () => {
	const f = (uid: string, line: number, over: Partial<Finding> = {}) => finding(uid, { locations: [{ file: 'src/a.ts', line, endLine: line + 2 }], ...over })
	const make = () => ({ findings: [f('a', 1), f('b', 2), f('c', 20), f('d', 1, { original: finding('d') })], assumptions: [{ uid: 'x', text: 't', basedOn: 'b', findings: ['c', 'a'] }] })
	const order = ['a', 'b', 'c', 'd']
	const r = make()
	assert.deepEqual(applyMerge(r, order, { groups: [{ keep: 1, drop: [3, 1] }] }), ['a'])
	assert.deepEqual(
		r.findings[0]!.locations.map((l) => l.line),
		[1, 20],
	)
	assert.deepEqual(r.assumptions[0]!.findings, ['a'])
	assert.equal(r.findings[2]!.status, 'dropped')
	const milder = make()
	Object.assign(milder.findings[0]!, { severity: 'medium', verification: 'not-needed', ruleId: 'definitions/choices-stay-up-to-date' })
	Object.assign(milder.findings[1]!, { verification: 'pending' })
	applyMerge(milder, order, { groups: [{ keep: 1, drop: [2] }] })
	const k = milder.findings[0]!
	assert.deepEqual([k.severity, k.verification, k.ruleId], ['high', 'pending', 'lifecycle/destroy-stops-everything'], 'a blocking problem stays blocking')
	for (const groups of [[{ keep: 1, drop: [] }], [{ keep: 0, drop: [1] }], [{ keep: 1, drop: [7] }], [{ keep: 1, drop: [4] }]]) {
		const same = make()
		applyMerge(same, order, { groups })
		assert.ok(
			same.findings.every((x) => x.status === 'open'),
			JSON.stringify(groups),
		)
	}
})
