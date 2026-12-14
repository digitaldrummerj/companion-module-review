// Is everything a review needs on this computer?
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { claudeEnv } from '../engine/claude.ts'
import { run } from '../engine/command.ts'
import type { Paths } from '../engine/workspace.ts'
import type { DoctorCheck } from '../shared/types.ts'

const TEMPLATES = ['js', 'ts'].flatMap((l) => ['', '-v2.0.4', '-v1'].map((s) => `companion-module-template-${l}${s}`))

async function ask(command: string, args: string[], env?: NodeJS.ProcessEnv): Promise<{ ok: boolean; text: string }> {
	try {
		const r = await run(command, args, { env, timeoutMs: 20_000 })
		return { ok: r.code === 0, text: (r.stdout || r.stderr).trim() }
	} catch (e) {
		return { ok: false, text: (e as Error).message }
	}
}

export async function checkSetup(paths: Paths): Promise<DoctorCheck[]> {
	const [claude, gh, pwsh, yarn] = await Promise.all([
		ask('claude', ['auth', 'status'], claudeEnv()),
		ask('gh', ['auth', 'status']),
		ask('pwsh', ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()']),
		ask('yarn', ['--version']),
	])
	let account: { loggedIn?: boolean; authMethod?: string; subscriptionType?: string } = {}
	try {
		account = JSON.parse(claude.text) as typeof account
	} catch {
		// Not signed in, or an older version that answers in plain text.
	}
	const onPlan = account.loggedIn === true && account.authMethod === 'claude.ai'
	const missing = TEMPLATES.filter((t) => !existsSync(join(paths.templates, t, 'package.json')))
	const pwshOk = pwsh.ok && Number(pwsh.text.split('.')[0]) >= 7
	return [
		{
			id: 'claude',
			label: 'Claude Code',
			ok: onPlan,
			detail: onPlan
				? `Signed in with your ${(account.subscriptionType ?? 'Claude').replace(/^./, (c) => c.toUpperCase())} plan`
				: account.loggedIn
					? 'Signed in, but not with a Claude plan'
					: 'Not installed or not signed in',
			fix: 'Install Claude Code, run `claude` in a terminal and sign in with your Claude plan.',
		},
		{ id: 'gh', label: 'GitHub', ok: gh.ok, detail: gh.ok ? 'Signed in' : 'Not signed in', fix: 'Install the GitHub CLI and run `gh auth login`.' },
		{ id: 'pwsh', label: 'PowerShell', ok: pwshOk, detail: pwshOk ? `Version ${pwsh.text}` : 'Version 7 or later is needed', fix: 'Install PowerShell 7. The template checks run in it.' },
		{ id: 'yarn', label: 'Yarn', ok: yarn.ok, detail: yarn.ok ? `Version ${yarn.text}` : 'Not found', fix: 'Run `corepack enable`, or `npm install -g corepack` first.' },
		{
			id: 'templates',
			label: 'Module templates',
			ok: missing.length === 0,
			detail: missing.length === 0 ? 'All six are there' : `Missing: ${missing.join(', ')}`,
			fix: 'Run `zsh setup.zsh --skip-plugin-install` or `pwsh setup.ps1 -SkipPluginInstall` in the repository.',
		},
	]
}
