// The Companion base package in the version a module uses, for Claude to look things up in.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { runOk } from './command.ts'
import type { CommandOptions } from './command.ts'

const NAME = '@companion-module/base'

/**
 * Downloads it from npm once per version. It never comes from the module's own node_modules, because
 * the module's code could have changed what's there.
 */
export async function basePackage(dataDir: string, version: string | null, options: CommandOptions = {}): Promise<string | null> {
	if (!version || !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) return null
	const home = join(dataDir, 'base')
	const ready = join(home, version)
	if (existsSync(join(ready, 'package.json'))) return ready
	mkdirSync(home, { recursive: true })
	const temp = mkdtempSync(join(home, 'download-'))
	try {
		await runOk('npm', ['pack', `${NAME}@${version}`, '--registry=https://registry.npmjs.org/', '--ignore-scripts', '--silent'], { ...options, cwd: temp, timeoutMs: 120_000 })
		const file = readdirSync(temp).find((f) => f.endsWith('.tgz'))
		if (!file) throw new Error(`npm has no ${NAME} ${version}`)
		await runOk('tar', ['-xzf', file], { ...options, cwd: temp })
		renameSync(join(temp, 'package'), ready)
		return ready
	} finally {
		rmSync(temp, { recursive: true, force: true })
	}
}
