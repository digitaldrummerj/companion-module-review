import { spawn } from 'node:child_process'

export interface CommandResult {
	code: number
	stdout: string
	stderr: string
	/** stdout and stderr in the order they came. */
	output: string
}

export interface CommandOptions {
	cwd?: string
	env?: NodeJS.ProcessEnv
	input?: string
	signal?: AbortSignal
	timeoutMs?: number
	onStdout?: (chunk: string) => void
}

export class CommandError extends Error {}
export class StoppedError extends Error {
	constructor() {
		super('Stopped')
	}
}

/** Runs a program without a shell. Resolves with any exit code; rejects when it can't start, is stopped or takes too long. */
export function run(command: string, args: string[], options: CommandOptions = {}): Promise<CommandResult> {
	return new Promise((resolve, reject) => {
		if (options.signal?.aborted) return reject(new StoppedError())
		const child = spawn(command, args, {
			cwd: options.cwd,
			env: options.env ?? process.env,
			stdio: ['pipe', 'pipe', 'pipe'],
			// Its own process group, so stopping it also stops what it started (yarn, webpack, …).
			detached: process.platform !== 'win32',
		})
		let stdout = ''
		let stderr = ''
		let output = ''
		let ended: Error | undefined
		const kill = (why: Error) => {
			ended ??= why
			const signal = (name: NodeJS.Signals) => {
				try {
					if (child.pid && process.platform !== 'win32') process.kill(-child.pid, name)
					else child.kill(name)
				} catch {
					// already gone
				}
			}
			signal('SIGTERM')
			setTimeout(() => signal('SIGKILL'), 3000).unref()
		}
		const onAbort = () => kill(new StoppedError())
		options.signal?.addEventListener('abort', onAbort, { once: true })
		const timer = options.timeoutMs
			? setTimeout(() => kill(new CommandError(`${command} took longer than ${Math.round(options.timeoutMs! / 60_000)} minutes`)), options.timeoutMs)
			: undefined
		child.stdout.setEncoding('utf8').on('data', (d: string) => {
			stdout += d
			output += d
			options.onStdout?.(d)
		})
		child.stderr.setEncoding('utf8').on('data', (d: string) => {
			stderr += d
			output += d
		})
		child.stdin.on('error', () => {}) // the program may end before reading its input
		child.stdin.end(options.input ?? '')
		const done = () => {
			clearTimeout(timer)
			options.signal?.removeEventListener('abort', onAbort)
		}
		child.on('error', (e: NodeJS.ErrnoException) => {
			done()
			reject(new CommandError(e.code === 'ENOENT' ? `${command} isn't installed, or not on the PATH` : `${command}: ${e.message}`))
		})
		child.on('close', (code) => {
			done()
			// Nothing a program started may stay behind.
			try {
				if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL')
			} catch {
				// all gone, as it should be
			}
			if (ended) reject(ended)
			else resolve({ code: code ?? 1, stdout, stderr, output })
		})
	})
}

/** Like run, but a failing exit code is an error. */
export async function runOk(command: string, args: string[], options: CommandOptions = {}): Promise<string> {
	const r = await run(command, args, options)
	if (r.code !== 0) throw new CommandError(`${command} ${args[0] ?? ''} failed: ${(r.stderr || r.stdout).trim().split('\n').slice(-5).join('\n')}`)
	return r.stdout
}

export const git = (dir: string, args: string[], options: CommandOptions = {}): Promise<string> => runOk('git', ['-C', dir, ...args], options)

/** For a module's clone: never runs hooks or helpers that the module's own tools may have set up there. */
export const SAFE_GIT = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false'] as const
export const moduleGit = (dir: string, args: string[], options: CommandOptions = {}): Promise<string> => git(dir, [...SAFE_GIT, ...args], options)

/** Lets at most `max` tasks run at the same time; the rest wait their turn. */
export class Limiter {
	private running = 0
	private waiting: (() => void)[] = []
	private readonly max: () => number
	constructor(max: () => number) {
		this.max = max
	}
	async run<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
		while (this.running >= Math.max(1, this.max())) {
			await new Promise<void>((resolve) => this.waiting.push(resolve))
		}
		if (signal?.aborted) {
			this.waiting.shift()?.()
			throw new StoppedError()
		}
		this.running++
		try {
			return await task()
		} finally {
			this.running--
			this.waiting.shift()?.()
		}
	}
}
