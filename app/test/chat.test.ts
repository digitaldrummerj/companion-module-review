import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { chatArgs } from '../src/engine/claude.ts'
import { writeReviewFile } from '../src/engine/reviewfile.ts'
import { loadSettings } from '../src/engine/rules.ts'
import { ReviewStore } from '../src/engine/store.ts'
import { addApi } from '../src/server/api.ts'
import { App } from '../src/server/http.ts'
import type { ChatMessage, Finding } from '../src/shared/types.ts'
import { finding, review, sh, tempWorkspace, write } from './helpers.ts'

const id = review().id

/** A server with one finished review, and a clone of its module. */
async function setUp(chat: string) {
	const w = tempWorkspace()
	write(w.dir, { 'fake/answer.mjs': `export async function* chat({ prompt, goOn, tool }) {\n${chat}\n}`, 'fake/calls.log': '' })
	process.env.FAKE_CLAUDE_DIR = join(w.dir, 'fake')
	sh(w.dir, 'init', '-q', '-b', 'main')
	const clone = join(w.paths.modules, 'companion-module-acme-box')
	write(clone, { 'src/main.ts': 'one\ntwo\nthree\n' })
	sh(w.dir, 'init', '-q', '-b', 'main', clone)
	sh(clone, 'add', '-A')
	sh(clone, 'commit', '-qm', 'x')
	sh(clone, 'tag', 'v1.1.0')
	write(clone, { 'src/main.ts': 'another version\n' })
	sh(clone, 'commit', '-qam', 'y')
	const store = new ReviewStore(w.paths.data)
	store.add(review({ findings: [finding('a'), finding('b'), finding('c', { severity: 'low' })] }))
	writeReviewFile(w.paths, store, id)
	const port = await new Promise<number>((resolve) => {
		const s = createServer().listen(0, '127.0.0.1', () => {
			const { port: free } = s.address() as AddressInfo
			s.close(() => resolve(free))
		})
	})
	const open = async () => {
		const app = new App(join(w.dir, 'web'))
		const api = addApi(app, w.paths, { offline: true, port, claudeCommand: join(import.meta.dirname, 'fixtures/fake-claude.mjs') })
		const server = await app.listen(port)
		return () => (api.stop(), app.closeEvents(), server.close())
	}
	const close = await open()
	const call = async (path: string, body?: object) => {
		const r = await fetch(`http://127.0.0.1:${port}/api/reviews/${id}${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body) })
		return { status: r.status, json: (await r.json()) as never }
	}
	const messages = async () => (await call('/chat')).json as ChatMessage[]
	const quiet = async () => {
		for (let i = 0; i < 400; i++) {
			const m = await messages()
			if (m.length > 0 && m.every((x) => x.status !== 'running' && x.status !== 'waiting')) return m
			await new Promise((r) => setTimeout(r, 25))
		}
		throw new Error(`Still busy: ${JSON.stringify(await messages())}`)
	}
	const findings = async () => ((await call('')).json as { findings: Finding[] }).findings
	const calls = () => readFileSync(join(w.dir, 'fake/calls.log'), 'utf8').trim().split('\n')
	return { ...w, call, messages, quiet, findings, calls, close, open }
}

test('a conversation: streams, remembers, waits its turn, and goes on after a restart', async () => {
	const w = await setUp(`
	if (prompt.includes('slow')) { yield 'Wor'; await new Promise((r) => setTimeout(r, 400)); yield 'king' }
	else yield (goOn ? 'again ' : 'first ') + (prompt.includes('<review>') ? 'with review' : 'without review') + (prompt.includes('This is about H2: Title b') ? ' about b' : '')`)
	let { close } = w
	try {
		await w.call('/chat', { text: 'Why?', about: 'b' })
		await w.call('/chat', { text: 'And slow?' })
		await w.call('/chat', { text: 'Never mind this one' })
		const waiting = (await w.messages()).filter((m) => m.status === 'waiting')
		assert.equal(waiting.length, 2)
		await w.call(`/chat/${waiting[1]!.id}/remove`, {})
		let m = await w.quiet()
		assert.deepEqual(
			m.map((x) => `${x.from}: ${x.text}`),
			['you: Why?', 'claude: first with review about b', 'you: And slow?', 'claude: Working'],
		)
		assert.equal(m[0]!.about, 'H2: Title b')
		for (const file of readdirSync(w.paths.reviews, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.md')))
			assert.doesNotMatch(readFileSync(join(w.paths.reviews, file), 'utf8'), /Why\?|And slow|with review about b|Working/, 'nothing that was said is in what the maintainer gets')
		assert.equal(readFileSync(join(w.paths.data, 'reviews', id, 'module', 'src/main.ts'), 'utf8'), 'one\ntwo\nthree\n', 'reads the reviewed version, whatever the clone is on')

		close()
		await new Promise((r) => setTimeout(r, 50))
		close = await w.open()
		await w.call('/chat', { text: 'Still there?' })
		m = await w.quiet()
		assert.equal(m.at(-1)!.text, 'again without review', 'it has seen this review')
		await w.call('/findings/a/drop', { reason: 'x' })
		await w.call('/chat', { text: 'Now?' })
		assert.equal((await w.quiet()).at(-1)!.text, 'again with review', 'the review changed meanwhile')
		assert.equal(new Set(w.calls().map((c) => c.split(' ').at(-1))).size, 1, 'one session')
	} finally {
		close()
		w.remove()
	}
})

test('Claude can change the review, and only in ways that make sense', async () => {
	const w = await setUp(`
	const out = []
	out.push(await tool('edit_finding', { id: 'h1', severity: 'medium', howToFix: 'Do this.' }))
	out.push(await tool('drop_finding', { id: 'H1', reason: 'The reviewer knows the device', remember: 'finding' }))
	out.push(await tool('add_finding', { severity: 'high', title: 'New one', whatGoesWrong: 'w', locations: [{ file: 'src/main.ts', line: 2 }] }))
	out.push(await tool('add_finding', { severity: 'high', title: 'Nowhere', whatGoesWrong: 'w', locations: [{ file: 'src/none.ts', line: 2 }] }))
	out.push(await tool('edit_finding', { id: 'H9', title: 'x' }))
	out.push(await tool('edit_finding', { id: 'H1', body: 'x' }))
	out.push(await tool('send_review', {}))
	yield out.map((x) => x.split('\\n')[0]).join('|')`)
	try {
		await w.call('/chat', { text: 'Change it' })
		const answer = (await w.quiet()).at(-1)!
		assert.equal(answer.status, 'done', answer.error)
		const lines = answer.text.split('|')
		assert.deepEqual(
			lines.map((l) => l.startsWith('ERROR')),
			[false, false, false, true, true, true, true],
			answer.text,
		)
		const f = await w.findings()
		const by = (t: string) => f.find((x) => x.title === t)!
		assert.deepEqual([by('Title a').severity, by('Title a').howToFix, by('Title a').original?.howToFix], ['medium', 'Do this.', 'c'], 'can be undone on the page')
		assert.deepEqual([by('Title b').status, by('Title b').dropReason], ['dropped', 'The reviewer knows the device'])
		assert.equal(by('New one').evidence[0]!.code, 'two')
		assert.ok(!by('Nowhere'))
		assert.equal(loadSettings(w.paths.rules, 'acme-box').dismissed[0]!.about, 'Title b')
		assert.match(readFileSync(join(w.paths.reviews, 'acme-box', review().fileName), 'utf8'), /### H1: New one/)
		assert.deepEqual(answer.changes, ['Changed H1, Title a: severity to medium, how to fix', 'Dropped H1, Title b, and never again for this module', 'Added New one'])
		assert.equal((await w.call('/tools', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status, 400, 'only during an answer')
	} finally {
		w.close()
		w.remove()
	}
})

test('stopping, an error, and a conversation that Claude no longer knows', async () => {
	const w = await setUp(`
	if (prompt.includes('Reviewer: wait')) yield 'knows what was said'
	else if (prompt.includes('wait')) { yield 'Half an ans'; await new Promise((r) => setTimeout(r, 20000)) }
	else if (prompt.includes('limit')) yield { error: 'Claude usage limit reached' }
	else if (goOn) yield { error: 'No conversation found with session ID: x' }
	else yield 'fresh'`)
	try {
		await w.call('/chat', { text: 'wait' })
		for (let i = 0; i < 200 && !(await w.messages()).some((m) => m.text === 'Half an ans'); i++) await new Promise((r) => setTimeout(r, 25))
		await w.call('/chat/stop', {})
		assert.deepEqual((await w.quiet()).map((m) => [m.text, m.status])[1], ['Half an ans', 'stopped'])
		await w.call('/chat', { text: 'limit' })
		const failed = (await w.quiet()).at(-1)!
		assert.equal(failed.status, 'failed')
		assert.match(failed.error!, /plan's limit/)
		await w.call('/chat', { text: 'hello' })
		assert.equal((await w.quiet()).at(-1)!.text, 'knows what was said')
		assert.ok(existsSync(join(w.paths.data, 'reviews', id, 'chat.json')))
	} finally {
		w.close()
		w.remove()
	}
})

test('in a conversation Claude can read and look things up, not run or write anything', () => {
	const args = chatArgs({ sessionId: 's', goOn: false, instructions: '', extraDirs: [], toolsUrl: 'http://x' })
	assert.equal(args[args.indexOf('--tools') + 1], 'Read,Grep,Glob,WebSearch,WebFetch')
	assert.ok(args.includes('--restricted') && args.includes('--strict-mcp-config'))
})
