#!/usr/bin/env node
// Stands in for `claude -p` in tests. FAKE_CLAUDE_DIR/answer.mjs decides what it says.
import { appendFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

let prompt = ''
const args = process.argv.slice(2)
const arg = (name) => args[args.indexOf(name) + 1]
for await (const chunk of process.stdin) prompt += chunk
const dir = process.env.FAKE_CLAUDE_DIR
if (args.includes('--include-partial-messages')) {
	// A conversation. answer.mjs exports chat({ prompt, goOn, tool }), which yields pieces of text.
	const print = (o) => console.log(JSON.stringify(o))
	const url = JSON.parse(arg('--mcp-config')).mcpServers.review.url
	const tool = async (name, input) => {
		print({ type: 'assistant', message: { content: [{ type: 'tool_use', name: `mcp__review__${name}`, input }] } })
		const r = await fetch(url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) })
		const { result } = await r.json()
		return `${result.isError ? 'ERROR ' : ''}${result.content[0].text}`
	}
	const { chat } = await import(pathToFileURL(join(dir, 'answer.mjs')).href)
	const goOn = args.includes('--resume')
	appendFileSync(join(dir, 'calls.log'), `chat ${goOn ? 'goes on' : 'starts'} ${arg(goOn ? '--resume' : '--session-id')}\n`)
	let text = ''
	for await (const piece of chat({ prompt, goOn, tool })) {
		if (piece.error) {
			print({ type: 'result', subtype: 'error', is_error: true, result: piece.error })
			process.exit(1)
		}
		text += piece
		print({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: piece } } })
	}
	print({ type: 'assistant', message: { content: [{ type: 'text', text }] } })
	print({ type: 'result', subtype: 'success', is_error: false, result: text })
	process.exit(0)
}
const kind = /^Make \S+ the reviewer/.test(prompt)
	? 'assign'
	: /^(Approve|Request changes for) version /.test(prompt)
		? 'portal'
		: /^Read who reviews/.test(prompt)
			? 'reviewers'
			: /^Several reviewers looked/.test(prompt)
				? 'merge'
				: /^Another reviewer reported/m.test(prompt)
					? 'verify'
					: /previous-review\.md\) is our review|previous-review\.md is our review/.test(prompt)
						? 'follow-up'
						: (/^# Your part: (.+)$/m.exec(prompt)?.[1] ?? 'unknown')
appendFileSync(join(dir, 'calls.log'), `${kind}\n`)
const { answer } = await import(pathToFileURL(join(dir, existsSync(join(dir, 'answer2.mjs')) ? 'answer2.mjs' : 'answer.mjs')).href)
const a = await answer(kind, prompt)
const print = (o) => console.log(JSON.stringify(o))
print({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'src/main.ts' } }] } })
if (a.error) {
	print({ type: 'result', subtype: 'error', is_error: true, result: a.error })
	process.exit(1)
}
const checked = [...prompt.matchAll(/^### ([a-z0-9-]+\/[a-z0-9-]+)$/gm)].map((m) => ({ ruleId: m[1], result: 'ok' }))
print({
	type: 'result',
	subtype: 'success',
	is_error: false,
	structured_output: ['verify', 'follow-up', 'merge', 'assign', 'reviewers', 'portal'].includes(kind) ? { ...(kind === 'merge' ? { groups: [] } : {}), ...a } : { findings: [], checked, ...a },
})
