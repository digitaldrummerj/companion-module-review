import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { writeReviewFile } from '../src/engine/reviewfile.ts'
import { loadSettings } from '../src/engine/rules.ts'
import { ReviewStore } from '../src/engine/store.ts'
import { addApi } from '../src/server/api.ts'
import { App, answerTo } from '../src/server/http.ts'
import { isTailscale, ownAddresses, ownNames } from '../src/server/network.ts'
import { review, sh, tempWorkspace, write } from './helpers.ts'

const freePort = () =>
	new Promise<number>((resolve) => {
		const s = createServer().listen(0, '127.0.0.1', () => {
			const { port } = s.address() as AddressInfo
			s.close(() => resolve(port))
		})
	})

async function setUp(names?: string[]) {
	const w = tempWorkspace()
	sh(w.dir, 'init', '-q', '-b', 'main')
	const store = new ReviewStore(w.paths.data)
	store.add(review())
	writeReviewFile(w.paths, store, review().id)
	write(w.dir, { 'web/index.html': '<p>page</p>', 'private.txt': 'private' })
	const port = await freePort()
	const app = new App(join(w.dir, 'web'), 'the-key')
	const api = addApi(app, w.paths, { offline: true })
	const server = await app.listen(port, names)
	const call = async (method: string, path: string, body?: object, headers: Record<string, string> = { 'x-review-key': 'the-key' }) => {
		const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, body: body && JSON.stringify(body) })
		const text = await r.text()
		return { status: r.status, text, json: r.headers.get('content-type')?.includes('json') ? JSON.parse(text) : undefined }
	}
	/** fetch doesn't let a test change the Host header. */
	const withHost = (host: string) => new Promise<number>((resolve) => request({ port, host: '127.0.0.1', path: '/api/threads', headers: { host } }, (r) => resolve(r.resume().statusCode!)).end())
	return { ...w, port, call, withHost, close: () => (api.stop(), app.closeEvents(), server.close(), w.remove()) }
}

const id = review().id

test('other websites and other programs cannot use the server', async () => {
	const w = await setUp()
	try {
		assert.equal(await w.withHost('evil.example'), 403)
		assert.equal((await w.call('POST', `/api/reviews/${id}/stop`, {}, { origin: 'http://evil.example', 'x-review-key': 'the-key' })).status, 403)
		assert.equal((await w.call('POST', `/api/reviews/${id}/stop`, {}, {})).status, 401, 'nothing works without the key')
		assert.equal((await w.call('GET', '/api/threads', undefined, { 'x-review-key': 'guess' })).status, 401)
		assert.equal((await w.call('GET', '/api/events', undefined, {})).status, 401)
		const hello = (await w.call('GET', '/api/hello?challenge=abc', undefined, {})).json
		assert.equal(hello.answer, answerTo('abc', 'the-key', w.port))
		assert.notEqual(hello.answer, answerTo('abc', 'the-key', w.port + 1))
		assert.ok(!JSON.stringify(hello).includes('the-key'))
		assert.equal((await w.call('GET', '/api/threads')).status, 200)
		for (const path of ['/../private.txt', '/%2e%2e/private.txt', '/..%2fprivate.txt']) assert.ok(!(await w.call('GET', path)).text.includes('private'))
		assert.equal((await w.call('GET', '/api/files/..%2f..%2fx/private.txt')).status, 400)
	} finally {
		w.close()
	}
})

test('other devices can connect only when asked for, and need the key too', async () => {
	const [local, open] = [await setUp(), await setUp(['desk.example.ts.net', 'desk'])]
	try {
		for (const address of ownAddresses()) {
			await assert.rejects(fetch(`http://${address}:${local.port}/`), 'nothing listens there')
			const threads = (key: string) => fetch(`http://${address}:${open.port}/api/threads`, { headers: { 'x-review-key': key, origin: `http://${address}:${open.port}` } })
			assert.equal((await threads('the-key')).status, 200)
			assert.equal((await threads('guess')).status, 401)
			assert.equal(await local.withHost(`${address}:${local.port}`), 403)
		}
		// 401: the name is fine, the key is missing.
		assert.equal(await open.withHost(`Desk.example.ts.net:${open.port}`), 401)
		assert.equal(await open.withHost(`desk:${open.port}`), 401)
		assert.equal(await open.withHost(`evil.example:${open.port}`), 403)
		assert.equal(await local.withHost(`desk:${local.port}`), 403)
	} finally {
		local.close()
		open.close()
	}
})

test("a second start never runs next to the first, also not on the network's address", async () => {
	const main = join(dirname(import.meta.dirname), 'src', 'server', 'main.ts')
	for (const names of [undefined, ['desk']]) {
		const w = await setUp(names)
		write(w.paths.data, { key: 'the-key' })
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
			assert.match(local.text, names ? /already running, also for other devices/ : /already running: /)
			assert.equal(network.code, names ? 0 : 1, network.text)
			assert.match(network.text, names ? /On other devices/ : /only for this computer/)
		} finally {
			w.close()
		}
	}
})

test('addresses and names of this computer', () => {
	assert.deepEqual(['100.64.0.1', '100.127.9.9', '100.63.0.1', '100.128.0.1', '192.168.1.2'].map(isTailscale), [true, true, false, false, false])
	const names = ownNames('desk.example.ts.net')
	assert.ok(names.includes('desk.example.ts.net') && names.includes('desk'))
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

test('settings and rules', async () => {
	const w = await setUp()
	try {
		assert.equal((await w.call('PUT', '/api/settings', { parallelCalls: 99, model: 'opus' })).json.parallelCalls, 8)
		assert.equal((await w.call('PUT', '/api/settings', { model: '--evil flag' })).status, 400)
		await w.call('PUT', '/api/rules', { rule: 'template/license', setting: { severity: 'low', reason: 'x' } })
		const rules = (await w.call('GET', '/api/rules?module=acme-box')).json.rules
		assert.equal(rules.find((r: { id: string }) => r.id === 'template/license').severity, 'low')
		assert.equal((await w.call('PUT', '/api/rules', { rule: 'no/such', setting: {} })).status, 404)
	} finally {
		w.close()
	}
})
