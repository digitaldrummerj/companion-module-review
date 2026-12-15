// Runs Claude Code in print mode with the reviewer's own login. The app never sees or stores the
// login; it only starts the installed `claude` program.
import { existsSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import type { PlanUsage } from '../shared/types.ts'
import { CommandError, StoppedError, run } from './command.ts'

export class PlanLimitError extends Error {}

export interface ClaudeRequest {
	prompt: string
	/** JSON schema the answer must follow. */
	schema: object
	/** Claude can read this folder and `extraDirs`, nothing else, and can't run commands or change files. */
	cwd: string
	extraDirs?: string[]
	/** Claude gets the reviewer's browser (Claude in Chrome) instead of files. */
	browser?: boolean
	model?: string
	timeoutMs: number
	signal?: AbortSignal
	onActivity?: (text: string) => void
	onUsage?: (usage: PlanUsage) => void
	/** For tests. */
	command?: string
}

/** Without these, print mode uses the plan the reviewer signed in with instead of paid API access. */
const API_VARIABLES = /^(ANTHROPIC_(API_KEY|AUTH_TOKEN|BASE_URL)|CLAUDE_CODE_USE_\w+|CLAUDECODE|CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|SSE_PORT))$/

export function claudeEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
	return Object.fromEntries(Object.entries(env).filter(([key]) => !API_VARIABLES.test(key)))
}

const BROWSER_TOOLS = ['tabs_context_mcp', 'tabs_create_mcp', 'tabs_close_mcp', 'navigate', 'get_page_text', 'read_page', 'find', 'computer', 'browser_batch']
	.map((t) => `mcp__claude-in-chrome__${t}`)
	.join(',')

export function claudeArgs(request: Pick<ClaudeRequest, 'schema' | 'extraDirs' | 'model' | 'browser'>): string[] {
	return [
		'-p',
		// No skills, plugins, hooks, MCP servers or CLAUDE.md: everything Claude needs is in the prompt.
		'--safe-mode',
		// File tools only work inside cwd and --add-dir.
		'--restricted',
		'--strict-mcp-config',
		...(request.browser ? ['--chrome', '--tools', '', '--allowedTools', BROWSER_TOOLS] : ['--tools', 'Read,Grep,Glob', '--allowedTools', 'Read,Grep,Glob']),
		'--permission-mode',
		'dontAsk',
		'--no-session-persistence',
		'--output-format',
		'stream-json',
		'--verbose',
		'--json-schema',
		JSON.stringify(request.schema),
		...(request.model ? ['--model', request.model] : []),
		...(request.extraDirs ?? []).flatMap((d) => ['--add-dir', d]),
	]
}

interface StreamLine {
	type?: string
	subtype?: string
	is_error?: boolean
	result?: string
	structured_output?: unknown
	message?: { content?: { type: string; name?: string; input?: Record<string, string> }[] }
	rate_limit_info?: {
		status?: string
		resetsAt?: number
		rateLimitType?: string
		unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number }>
	}
}

const clock = (seconds?: number) => (seconds ? new Date(seconds * 1000).toISOString() : null)

export async function askClaude<T>(request: ClaudeRequest): Promise<T> {
	let buffer = ''
	let final: StreamLine | undefined
	let limited: string | null | undefined
	const onLine = (line: string) => {
		let event: StreamLine
		try {
			event = JSON.parse(line) as StreamLine
		} catch {
			return // not part of the stream
		}
		if (event.type === 'assistant') {
			for (const c of event.message?.content ?? []) {
				if (c.type !== 'tool_use' || !c.name || !c.input) continue
				const what =
					c.name === 'Read'
						? `Reading ${short(c.input.file_path, request)}`
						: c.name === 'Grep'
							? `Searching for ${c.input.pattern}`
							: c.name === 'Glob'
								? `Looking for ${c.input.pattern}`
								: c.name.startsWith('mcp__claude-in-chrome')
									? 'Working in your browser'
									: 'Writing down the result'
				request.onActivity?.(what)
			}
		} else if (event.type === 'rate_limit_event' && event.rate_limit_info) {
			const info = event.rate_limit_info
			if (info.status === 'rejected') limited = clock(info.resetsAt)
			for (const [window, w] of Object.entries(info.unifiedWindows ?? {})) {
				if (w.utilization !== undefined) request.onUsage?.({ window, utilization: w.utilization, resetsAt: clock(w.resetsAt), seenAt: new Date().toISOString() })
			}
		} else if (event.type === 'result') final = event
	}
	const r = await run(request.command ?? 'claude', claudeArgs(request), {
		cwd: request.cwd,
		env: claudeEnv(),
		input: request.prompt,
		signal: request.signal,
		timeoutMs: request.timeoutMs,
		onStdout: (chunk) => {
			buffer += chunk
			const lines = buffer.split('\n')
			buffer = lines.pop()!
			lines.forEach(onLine)
		},
	})
	if (buffer.trim()) onLine(buffer)
	if (request.signal?.aborted) throw new StoppedError()

	const text = final?.result ?? r.stderr.trim()
	if (final && !final.is_error && final.structured_output !== undefined) return final.structured_output as T
	if (limited !== undefined || /usage limit|limit reached|hit your .*limit/i.test(text)) {
		throw new PlanLimitError(`Your Claude plan's limit is reached${limited ? `. It resets ${new Date(limited).toLocaleString()}` : ''}. Resume the review after that.`)
	}
	if (/log ?in|authenticat|oauth/i.test(text)) throw new CommandError(`Claude isn't signed in. Run \`claude\` in a terminal and sign in. (${text.slice(0, 200)})`)
	throw new CommandError(text ? `Claude stopped: ${text.slice(0, 400)}` : `Claude ended without an answer (exit code ${r.code})`)
}

function short(file: string | undefined, request: ClaudeRequest): string {
	if (!file) return 'a file'
	for (const dir of [request.cwd, ...(request.extraDirs ?? [])]) if (file.startsWith(`${dir}/`)) return file.slice(dir.length + 1)
	return file
}

export function onPath(program: string, env: NodeJS.ProcessEnv = process.env): boolean {
	const names = process.platform === 'win32' ? [`${program}.exe`, `${program}.cmd`] : [program]
	return (env.PATH ?? '').split(delimiter).some((dir) => names.some((n) => existsSync(join(dir, n))))
}
