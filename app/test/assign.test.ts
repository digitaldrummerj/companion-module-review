import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { Assigner, answerPrompt } from '../src/engine/assign.ts'
import { claudeArgs } from '../src/engine/claude.ts'
import { DEFAULT_SETTINGS } from '../src/shared/types.ts'
import { tempWorkspace, write } from './helpers.ts'

function setUp(answer: string, user: string | null = 'Me') {
	const w = tempWorkspace()
	write(w.dir, { 'fake/answer.mjs': answer, 'fake/calls.log': '' })
	process.env.FAKE_CLAUDE_DIR = join(w.dir, 'fake')
	const open = () =>
		new Assigner({ dataDir: w.paths.data, user: async () => user, settings: () => DEFAULT_SETTINGS, onChange: () => {}, claudeCommand: join(import.meta.dirname, 'fixtures/fake-claude.mjs') })
	const calls = () => readFileSync(join(w.dir, 'fake/calls.log'), 'utf8').trim().split('\n').filter(Boolean)
	return { ...w, open, calls }
}

test('the portal list is read once, and only modules from the queue count', async () => {
	const w = setUp(
		"export const answer = () => ({ problem: null, modules: [{ module: 'Free-Box', reviewer: null }, { module: 'taken-box', reviewer: 'jdoe' }, { module: 'made-up', reviewer: null }] })",
	)
	try {
		const a = w.open()
		const want = { 'free-box': null, 'taken-box': 'jdoe' }
		assert.deepEqual(await a.lookUp(['free-box', 'taken-box']), want)
		assert.deepEqual(await w.open().lookUp(['free-box', 'taken-box']), want, 'kept when the app starts again')
		assert.deepEqual(w.calls(), ['reviewers'])
		assert.deepEqual(await a.lookUp(['free-box', 'not-listed']), { 'free-box': null }, 'a module without an answer is not called free')
		assert.equal(a.reviewer('made-up'), undefined)
	} finally {
		w.remove()
	}
})

test('assigning: yours, somebody else’s, and when it goes wrong', async () => {
	const w = setUp(`export const answer = (_kind, prompt) =>
	prompt.includes('"taken-box"') ? { outcome: 'someone-else', reviewer: 'jdoe', problem: null }
	: prompt.includes('"own-box"') ? { outcome: 'someone-else', reviewer: 'me', problem: null }
	: prompt.includes('"bad-box"') ? { outcome: 'failed', reviewer: null, problem: 'The browser is closed.' }
	: { outcome: 'assigned', reviewer: 'Me', problem: null }`)
	try {
		const a = w.open()
		assert.equal((await a.assign('free-box')).outcome, 'assigned')
		assert.equal((await a.assign('free-box')).outcome, 'already-yours')
		assert.equal(w.calls().length, 1, 'a second version of the module needs no browser')
		assert.deepEqual(await a.assign('taken-box'), { outcome: 'someone-else', reviewer: 'jdoe', problem: null })
		assert.equal((await a.assign('own-box')).outcome, 'already-yours')
		const before = w.calls().length
		assert.equal((await a.assign('bad-box')).problem, 'The browser is closed.')
		assert.equal(w.calls().length, before + 2, 'tried twice')
		assert.deepEqual([a.takenBy('taken-box', 'ME'), a.takenBy('free-box', 'ME'), a.takenBy('taken-box', null)], ['jdoe', null, null])
		assert.deepEqual([a.reviewer('free-box'), a.reviewer('taken-box'), a.reviewer('bad-box')], ['Me', 'jdoe', undefined])
		assert.equal(a.busy.size, 0)
		a.forgetOthers(['free-box'])
		assert.equal(a.takenBy('taken-box', 'Me'), null, 'no longer waiting in the portal')
	} finally {
		w.remove()
	}
	const nobody = setUp('', null)
	try {
		await assert.rejects(nobody.open().assign('free-box'), /gh auth login/)
	} finally {
		nobody.remove()
	}
})

test('with the browser, Claude gets no files and no commands', () => {
	const args = claudeArgs({ schema: {}, browser: true })
	assert.equal(args[args.indexOf('--tools') + 1], '')
	assert.ok(args.includes('--chrome'))
	assert.ok(!args.join(' ').includes('javascript') && !args.join(' ').includes('Read'))
	assert.ok(!claudeArgs({ schema: {} }).includes('--chrome'))
})

test('answering in the portal: the right button, the dialog for this version, and the message as paragraphs', async () => {
	const w = setUp(`export const answer = (_kind, prompt) =>
	prompt.startsWith('Approve') ? { outcome: 'approved', status: 'Approved', problem: null } : { outcome: 'changes-requested', status: 'Changes Requested', problem: null }`)
	try {
		const a = w.open()
		const message = 'Here are the findings: URL\n\nPlease fix the critical and high findings.\n\nNote: The findings are AI generated and human reviewed.'
		assert.deepEqual(await a.answer({ module: 'acme-box', tag: 'v1.1.0', approve: false, message }), { outcome: 'changes-requested', status: 'Changes Requested', problem: null })
		assert.equal((await a.answer({ module: 'acme-box', tag: 'v1.1.0', approve: true, message: '' })).outcome, 'approved')
		assert.deepEqual(w.calls(), ['portal', 'portal'], 'never tried twice')
	} finally {
		w.remove()
	}
})

test('the portal prompt names the row, the dialog and the final button', () => {
	const changes = answerPrompt({ module: 'acme-box', tag: 'v1.1.0', approve: false, message: 'Here: URL\n\nPlease fix.\n\nNote: AI.' }, 'https://portal')
	assert.match(changes, /^Request changes for version v1\.1\.0 of the module "acme-box"/)
	assert.match(changes, /Open https:\/\/portal\/modules\/companion-connection\/manage\/acme-box/)
	assert.match(changes, /must be titled "Request Changes for v1\.1\.0"/)
	assert.match(changes, /   1\. Here: URL\n   2\. Please fix\.\n   3\. Note: AI\./)
	assert.match(changes, /Click the dialog's "Submit" button/)
	assert.match(changes, /click it at most once/)
	const approve = answerPrompt({ module: 'acme-box', tag: 'v1.1.0', approve: true, message: 'Approved. A few optional suggestions are here: URL' }, 'https://portal')
	assert.match(approve, /must be titled "Approve acme-box v1\.1\.0\?"/)
	assert.match(approve, /type exactly: Approved\. A few optional suggestions are here: URL/)
	assert.match(approve, /"Approve with comments" button/)
	assert.match(answerPrompt({ module: 'acme-box', tag: 'v1.1.0', approve: true, message: '' }, 'https://portal'), /Leave the comments box empty\.[\s\S]*"Approve" button/)
})
