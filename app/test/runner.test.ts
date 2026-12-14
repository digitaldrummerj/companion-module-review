import assert from 'node:assert/strict'
import { chmodSync, existsSync, lstatSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import type { PortalVersion } from '../src/engine/portal.ts'
import { baseline, checkoutModule, knownTagCommit, quote } from '../src/engine/repo.ts'
import { Runner } from '../src/engine/runner.ts'
import { ReviewStore } from '../src/engine/store.ts'
import { DEFAULT_SETTINGS } from '../src/shared/types.ts'
import type { Review } from '../src/shared/types.ts'
import { canRunChecks, sh, tempWorkspace, write } from './helpers.ts'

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
	if (kind === 'verify') return { verdict: prompt.includes('Wrong claim') ? 'refuted' : 'confirmed', severity: 'high', locations: [{ file: 'src/main.ts', line: 5, endLine: 7 }], confirmBy: 'look', reason: 'checked', assumptions: [] }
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
			settings: () => ({ ...DEFAULT_SETTINGS, runBuild: false }),
			claudeCommand: join(import.meta.dirname, 'fixtures/fake-claude.mjs'),
			versions: async () => versions,
			repoUrl: () => origin,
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
		assert.equal(by('Old problem').droppedBy, 'engine')
		assert.equal(by('Something else').ruleId, 'open/unlisted')
		assert.ok(by('Something else').maybeDuplicateOf === leak.uid || leak.maybeDuplicateOf === by('Something else').uid, 'both point at destroy()')
		assert.ok(r.findings.some((f) => f.ruleId === 'template/required-files' && f.status === 'open'))
		assert.ok(r.findings.some((f) => f.ruleId === 'package/version'), 'package.json still says 1.0.0')
		assert.equal(w.calls().filter((c) => c === 'verify').length, 2)

		const md = readFileSync(join(w.paths.reviews, 'acme-box', r.fileName), 'utf8')
		assert.match(md, /Deleted connections keep polling/)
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
		const failed = await until(first.store, id, ended)
		assert.equal(failed.runStatus, 'failed')
		assert.match(failed.runError!, /plan's limit is reached/)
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
		// A copy made by the older scripts still has the link.
		unlinkSync(file)
		symlinkSync(join(w.dir, 'secret.txt'), file)
		sh(dir, 'config', 'core.symlinks', 'true')
		// And hooks that the module's install step set up.
		write(dir, { 'hooks/post-checkout': `#!/bin/sh\ntouch '${w.dir}/hook-ran'\n` })
		chmodSync(join(dir, 'hooks/post-checkout'), 0o755)
		sh(dir, 'config', 'core.hooksPath', join(dir, 'hooks'))
		await checkoutModule(w.paths.modules, 'acme-box', 'v1.0.0', {}, repo)
		assert.ok(!lstatSync(file).isSymbolicLink())
		assert.ok(!existsSync(join(w.dir, 'hook-ran')))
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
