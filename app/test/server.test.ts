import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { onPath } from '../src/engine/claude.ts'
import { writeReviewFile } from '../src/engine/reviewfile.ts'
import { loadSettings } from '../src/engine/rules.ts'
import { ReviewStore } from '../src/engine/store.ts'
import { addApi } from '../src/server/api.ts'
import { App } from '../src/server/http.ts'
import type { Review } from '../src/shared/types.ts'
import { review, sh, tempWorkspace, write } from './helpers.ts'

const freePort = () =>
	new Promise<number>((resolve) => {
		const s = createServer().listen(0, '127.0.0.1', () => {
			const { port } = s.address() as AddressInfo
			s.close(() => resolve(port))
		})
	})

async function setUp(network = false, ...more: Review[]) {
	const w = tempWorkspace()
	sh(w.dir, 'init', '-q', '-b', 'main')
	const store = new ReviewStore(w.paths.data)
	for (const r of [review(), ...more]) store.add(r)
	writeReviewFile(w.paths, store, review().id)
	write(w.dir, { 'web/index.html': '<p>page</p>', 'private.txt': 'private' })
	const port = await freePort()
	const app = new App(join(w.dir, 'web'))
	const api = addApi(app, w.paths, { offline: true })
	const server = await app.listen(port, network)
	const call = async (method: string, path: string, body?: object, headers: Record<string, string> = {}) => {
		const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, body: body && JSON.stringify(body) })
		const text = await r.text()
		return { status: r.status, text, json: r.headers.get('content-type')?.includes('json') ? JSON.parse(text) : undefined }
	}
	/** fetch doesn't let a test change the Host header. */
	const withHost = (host: string) => new Promise<number>((resolve) => request({ port, host: '127.0.0.1', path: '/api/threads', headers: { host } }, (r) => resolve(r.resume().statusCode!)).end())
	return { ...w, port, call, withHost, close: () => (api.stop(), app.closeEvents(), server.close(), w.remove()) }
}

const id = review().id

test('other websites cannot use the server', async () => {
	const w = await setUp()
	try {
		assert.equal(await w.withHost('evil.example'), 403)
		assert.equal((await w.call('POST', `/api/reviews/${id}/stop`, {}, { origin: 'http://evil.example' })).status, 403)
		assert.equal((await w.call('GET', '/api/threads')).status, 200)
		for (const path of ['/../private.txt', '/%2e%2e/private.txt', '/..%2fprivate.txt']) assert.ok(!(await w.call('GET', path)).text.includes('private'))
		assert.equal((await w.call('GET', '/api/files/..%2f..%2fx/private.txt')).status, 400)
	} finally {
		w.close()
	}
})

test('other devices can connect only when asked for', async () => {
	const [local, open] = [await setUp(), await setUp(true)]
	try {
		assert.equal(await local.withHost(`desk:${local.port}`), 403)
		assert.equal(await open.withHost(`desk:${open.port}`), 200)
		assert.equal((await open.call('GET', '/api/threads', undefined, { origin: 'http://evil.example' })).status, 403)
	} finally {
		local.close()
		open.close()
	}
})

test("a second start never runs next to the first, also not on the network's address", async () => {
	const main = join(dirname(import.meta.dirname), 'src', 'server', 'main.ts')
	for (const open of [false, true]) {
		const w = await setUp(open)
		const start = (...args: string[]) =>
			new Promise<{ code: number | null; text: string }>((done) => {
				const child = spawn(process.execPath, [main, '--no-open', '--port', String(w.port), ...args], { env: { ...process.env, COMPANION_REVIEW_ROOT: w.dir }, timeout: 15_000 })
				let text = ''
				for (const s of [child.stdout, child.stderr]) s.on('data', (d) => (text += String(d)))
				child.on('close', (code) => done({ code, text }))
			})
		try {
			const [local, network] = [await start(), await start('--network')]
			assert.equal(local.code, 0, local.text)
			assert.match(local.text, open ? /already running, also for other devices/ : /already running: /)
			assert.equal(network.code, open ? 0 : 1, network.text)
			assert.match(network.text, open ? /already running, also for other devices/ : /only for this computer/)
		} finally {
			w.close()
		}
	}
})

test('an edit on the page changes the finding and the file', async () => {
	const w = await setUp()
	try {
		const edited = await w.call('PATCH', `/api/reviews/${id}/findings/a`, { title: 'From the page', severity: 'medium' })
		assert.equal(edited.json.ids.a, 'M1')
		assert.match(readFileSync(join(w.paths.reviews, 'acme-box', review().fileName), 'utf8'), /### M1: From the page/)
		assert.equal((await w.call('PATCH', `/api/reviews/${id}/findings/zzz`, { title: 'x' })).status, 400)
		const dropped = await w.call('POST', `/api/reviews/${id}/findings/b/drop`, { reason: 'agreed with the maintainer', remember: 'finding' })
		assert.equal(dropped.json.approved, true)
		assert.equal(loadSettings(w.paths.rules, 'acme-box').dismissed[0]!.about, 'Title b')
		await w.call('POST', `/api/reviews/${id}/findings/a/drop`, { remember: 'rule' })
		assert.equal(loadSettings(w.paths.rules, 'acme-box').rules['lifecycle/destroy-stops-everything']!.severity, 'off')
	} finally {
		w.close()
	}
})

test('an older review that was not sent can be opened for editing, a sent one only read', async () => {
	const w = await setUp()
	try {
		const name = 'review-old-box-v1.0.0-20261101-100000.md'
		write(w.paths.reviews, {
			[`old-box/${name}`]:
				'# Review: old\n\n| Field | Value |\n| --- | --- |\n| **Version** | v1.0.0 |\n\n## Verdict: ❌ Changes Required\n\n## 🟠 High\n\n### H1: A\n\ntext\n\n### H2: B\n\nsee [H1: A](#h1-a)\n',
			'other-module/review-other-module-v1.0.0-20261101-100000.md': '# x\n',
		})
		write(w.paths.reviews, { 'TRACKER.md': readFileSync(w.paths.tracker, 'utf8').replace('other-module/x.md', 'other-module/review-other-module-v1.0.0-20261101-100000.md') })
		assert.equal((await w.call('POST', '/api/files/other-module/review-other-module-v1.0.0-20261101-100000.md/open')).status, 409)
		const opened = (await w.call('POST', `/api/files/old-box/${name}/open`)).json
		assert.equal(opened.findings.length, 2)
		const a = opened.findings[0].uid
		await w.call('PATCH', `/api/reviews/${opened.id}/findings/${a}`, { severity: 'low' })
		const text = readFileSync(join(w.paths.reviews, 'old-box', name), 'utf8')
		assert.match(text, /### H1: B\n\nsee \[L1: A\]\(#l1-a\)/)
		assert.match(text, /\| \*\*Version\*\* \| v1\.0\.0 \|/)
	} finally {
		w.close()
	}
})

test('several reviews start only when all of them are named properly', async () => {
	const w = await setUp()
	try {
		for (const versions of [
			[
				{ module: 'acme-box', tag: 'v1.2.0' },
				{ module: '../x', tag: 'v1.0.0' },
			],
			[{ module: 'acme-box', tag: '--evil' }],
			[{ module: 'acme-box' }],
		])
			assert.equal((await w.call('POST', '/api/reviews/several', { versions })).status, 400)
		assert.equal((await w.call('GET', '/api/threads')).json.flatMap((g: { threads: object[] }) => g.threads).length, 2, 'nothing was started')
		assert.equal((await w.call('POST', '/api/assign', { module: 'acme-box' })).status, 400, 'nobody is signed in')
	} finally {
		w.close()
	}
})

test('settings and rules', async () => {
	const w = await setUp()
	try {
		assert.equal((await w.call('PUT', '/api/settings', { parallelReviews: 99, model: 'opus', effort: 'high' })).json.parallelReviews, 10)
		assert.equal((await w.call('PUT', '/api/settings', { effort: 'enormous' })).status, 400)
		assert.equal((await w.call('PUT', '/api/settings', { model: '--evil flag' })).status, 400)
		await w.call('PUT', '/api/rules', { rule: 'template/license', setting: { severity: 'low', reason: 'x' } })
		const rules = (await w.call('GET', '/api/rules?module=acme-box')).json.rules
		assert.equal(rules.find((r: { id: string }) => r.id === 'template/license').severity, 'low')
		assert.equal((await w.call('PUT', '/api/rules', { rule: 'no/such', setting: {} })).status, 404)
	} finally {
		w.close()
	}
})

test('updating the templates goes on with the failed reviews, but only when it worked', { skip: !onPath('pwsh') }, async (t) => {
	const w = await setUp(false, review({ id: 'failed', module: 'other-box', runStatus: 'failed' }))
	const failed = async () => (await w.call('GET', '/api/reviews/failed')).json.runStatus === 'failed'
	const real = globalThis.fetch
	// The review that goes on asks the portal first. Never the real one.
	t.mock.method(globalThis, 'fetch', (url: string, o?: RequestInit) => (String(url).startsWith('http://127.0.0.1') ? real(url, o) : new Promise(() => {})))
	try {
		w.paths.scripts = join(w.dir, 'scripts')
		const script = (text: string) => write(w.dir, { 'scripts/update-templates.ps1': `param([switch]$Yes)\nif (-not $Yes) { 'Aborted.'; exit 0 }\n${text}` })
		script("'It broke'; exit 1")
		const broken = await w.call('POST', '/api/templates/update', { resume: true })
		assert.deepEqual([broken.status, broken.json.error, await failed()], [500, 'It broke', true])
		script("'Updated'")
		assert.deepEqual([(await w.call('POST', '/api/templates/update', {})).json.output, await failed()], ['Updated', true])
		assert.deepEqual([(await w.call('POST', '/api/templates/update', { resume: true })).json.output, await failed()], ['Updated', false])
		// It runs now, and compares with the templates.
		assert.match((await w.call('POST', '/api/templates/update', {})).json.error, /running reviews/)
	} finally {
		w.close()
	}
})
