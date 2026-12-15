#!/usr/bin/env node
// Stands in for `claude -p` in tests. FAKE_CLAUDE_DIR/answer.mjs decides what it says.
import { appendFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

let prompt = ''
for await (const chunk of process.stdin) prompt += chunk
const dir = process.env.FAKE_CLAUDE_DIR
const kind = /^Make \S+ the reviewer/.test(prompt)
	? 'assign'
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
	structured_output: ['verify', 'follow-up', 'merge', 'assign', 'reviewers'].includes(kind) ? { ...(kind === 'merge' ? { groups: [] } : {}), ...a } : { findings: [], checked, ...a },
})
