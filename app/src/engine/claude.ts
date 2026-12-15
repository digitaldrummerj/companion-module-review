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
	effort?: string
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

export function claudeArgs(request: Pick<ClaudeRequest, 'schema' | 'extraDirs' | 'model' | 'effort' | 'browser'>): string[] {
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
		...(request.effort ? ['--effort', request.effort] : []),
		...(request.extraDirs ?? []).flatMap((d) => ['--add-dir', d]),
	]
}

interface StreamLine {
	type?: string
	subtype?: string
	is_error?: boolean
	result?: string
	structured_output?: unknown
	message?: { content?: { type: string; text?: string; name?: string; input?: Record<string, string> }[] }
	event?: { delta?: { type?: string; text?: string } }
	rate_limit_info?: {
		status?: string
		resetsAt?: number
		rateLimitType?: string
		unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number }>
	}
}

const clock = (seconds?: number) => (seconds ? new Date(seconds * 1000).toISOString() : null)

interface CallRequest {
	prompt: string
	cwd: string
	timeoutMs: number
	env?: NodeJS.ProcessEnv
	signal?: AbortSignal
	onUsage?: (usage: PlanUsage) => void
	command?: string
}

/** Starts Claude and reads its stream. Resolves with the last line, or throws an error a person can act on. */
async function callClaude(args: string[], request: CallRequest, onEvent: (event: StreamLine) => void, isAnswer: (final: StreamLine) => boolean): Promise<StreamLine> {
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
		if (event.type === 'rate_limit_event' && event.rate_limit_info) {
			const info = event.rate_limit_info
			if (info.status === 'rejected') limited = clock(info.resetsAt)
			for (const [window, w] of Object.entries(info.unifiedWindows ?? {})) {
				if (w.utilization !== undefined) request.onUsage?.({ window, utilization: w.utilization, resetsAt: clock(w.resetsAt), seenAt: new Date().toISOString() })
			}
		} else if (event.type === 'result') final = event
		else onEvent(event)
	}
	const r = await run(request.command ?? 'claude', args, {
		cwd: request.cwd,
		env: { ...claudeEnv(), ...request.env },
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
	if (final && !final.is_error && isAnswer(final)) return final

	const text = final?.result ?? r.stderr.trim()
	if (limited !== undefined || /usage limit|limit reached|hit your .*limit/i.test(text)) {
		throw new PlanLimitError(`Your Claude plan's limit is reached${limited ? `. It resets ${new Date(limited).toLocaleString()}` : ''}. Go on after that.`)
	}
	if (/log ?in|authenticat|oauth/i.test(text)) throw new CommandError(`Claude isn't signed in. Run \`claude\` in a terminal and sign in. (${text.slice(0, 200)})`)
	throw new CommandError(text ? `Claude stopped: ${text.slice(0, 400)}` : `Claude ended without an answer (exit code ${r.code})`)
}

/** What a tool call looks like to the reviewer. */
function describeTool(name: string, input: Record<string, string>, dirs: string[]): string {
	if (name === 'Read') return `Reading ${short(input.file_path, dirs)}`
	if (name === 'Grep') return `Searching for ${input.pattern}`
	if (name === 'Glob') return `Looking for ${input.pattern}`
	if (name === 'WebSearch') return `Searching the web for ${input.query}`
	if (name === 'WebFetch') return `Opening ${input.url}`
	if (name.startsWith('mcp__claude-in-chrome')) return 'Working in your browser'
	if (name.startsWith('mcp__review')) return 'Changing the review'
	return 'Writing down the result'
}

const toolCalls = (event: StreamLine) => (event.type === 'assistant' ? (event.message?.content ?? []).filter((c) => c.type === 'tool_use' && c.name && c.input) : [])

/** One question with an answer in a fixed form. */
export async function askClaude<T>(request: ClaudeRequest): Promise<T> {
	const dirs = [request.cwd, ...(request.extraDirs ?? [])]
	const final = await callClaude(
		claudeArgs(request),
		request,
		(event) => {
			for (const c of toolCalls(event)) request.onActivity?.(describeTool(c.name!, c.input!, dirs))
		},
		(f) => f.structured_output !== undefined,
	)
	return final.structured_output as T
}

export interface ChatRequest extends CallRequest {
	/** Claude keeps the conversation under this id. */
	sessionId: string
	/** The conversation exists already. */
	goOn: boolean
	instructions: string
	extraDirs: string[]
	/** Address of the tools that change the review. */
	toolsUrl: string
	model?: string
	effort?: string
	/** The answer so far. */
	onText: (text: string) => void
	onActivity: (text: string) => void
}

/** Claude doesn't know the conversation any more. */
export class LostSessionError extends Error {}

const CHAT_TOOLS = 'Read,Grep,Glob,WebSearch,WebFetch'

export function chatArgs(r: Pick<ChatRequest, 'sessionId' | 'goOn' | 'instructions' | 'extraDirs' | 'toolsUrl' | 'model' | 'effort'>): string[] {
	return [
		'-p',
		// Safe mode would also leave out the tools below. These three keep the reviewer's own setup out.
		'--restricted',
		'--strict-mcp-config',
		'--disable-slash-commands',
		'--mcp-config',
		JSON.stringify({ mcpServers: { review: { type: 'http', url: r.toolsUrl } } }),
		'--tools',
		CHAT_TOOLS,
		'--allowedTools',
		`${CHAT_TOOLS},mcp__review`,
		'--permission-mode',
		'dontAsk',
		r.goOn ? '--resume' : '--session-id',
		r.sessionId,
		'--append-system-prompt',
		r.instructions,
		'--output-format',
		'stream-json',
		'--include-partial-messages',
		'--verbose',
		...(r.model ? ['--model', r.model] : []),
		...(r.effort ? ['--effort', r.effort] : []),
		...r.extraDirs.flatMap((d) => ['--add-dir', d]),
	]
}

/** One message in a conversation. Resolves with the whole answer. */
export async function chatWithClaude(request: ChatRequest): Promise<string> {
	const dirs = [request.cwd, ...request.extraDirs]
	/** Finished pieces of text, and the one being written. Claude writes some before and some after it looks things up. */
	const done: string[] = []
	let partial = ''
	const text = () => [...done, partial].filter((t) => t.trim()).join('\n\n')
	// A module's own CLAUDE.md must not give instructions here.
	const env = { ...request.env, CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' }
	try {
		await callClaude(
			chatArgs(request),
			{ ...request, env },
			(event) => {
				if (event.type === 'stream_event' && event.event?.delta?.type === 'text_delta') {
					partial += event.event.delta.text ?? ''
					request.onText(text())
				}
				if (event.type !== 'assistant') return
				for (const c of event.message?.content ?? []) {
					if (c.type !== 'text') continue
					done.push(c.text ?? '')
					partial = ''
					request.onText(text())
				}
				for (const c of toolCalls(event)) request.onActivity(describeTool(c.name!, c.input!, dirs))
			},
			() => true,
		)
	} catch (e) {
		if (request.goOn && /no conversation found/i.test((e as Error).message)) throw new LostSessionError()
		throw e
	}
	return text()
}

function short(file: string | undefined, dirs: string[]): string {
	if (!file) return 'a file'
	for (const dir of dirs) if (file.startsWith(`${dir}/`)) return file.slice(dir.length + 1)
	return file
}

export function onPath(program: string, env: NodeJS.ProcessEnv = process.env): boolean {
	const names = process.platform === 'win32' ? [`${program}.exe`, `${program}.cmd`] : [program]
	return (env.PATH ?? '').split(delimiter).some((dir) => names.some((n) => existsSync(join(dir, n))))
}
