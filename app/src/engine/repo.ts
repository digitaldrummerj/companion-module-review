// The local copy of a module. It's only for reading and building; nothing is ever committed or pushed from it.
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { SAFE_GIT, moduleGit, run, runOk } from './command.ts'
import type { CommandOptions } from './command.ts'
import type { CodeLocation, Evidence } from '../shared/types.ts'

/**
 * Symlinks are written as small text files. A module could otherwise link to a private file on the
 * reviewer's computer, and a check could quote it in a public review.
 */
const NO_LINKS = ['-c', 'core.symlinks=false']

const repoOf = (module: string) => `https://github.com/bitfocus/companion-module-${module}`

/** Clones the module, or gets what's new. Leaves the files of an existing clone as they are. */
async function fetchModule(modulesDir: string, module: string, options: CommandOptions, url: string): Promise<string> {
	const dir = join(modulesDir, `companion-module-${module}`)
	if (!existsSync(dir)) {
		mkdirSync(modulesDir, { recursive: true })
		await runOk('git', [...NO_LINKS, 'clone', '--quiet', '--config', 'core.symlinks=false', '--', url, dir], options)
	} else {
		// A moved tag (a version submitted again) has to replace the old one.
		await moduleGit(dir, ['fetch', '--tags', '--force', '--quiet', 'origin'], options)
	}
	return dir
}

export async function checkoutModule(modulesDir: string, module: string, tag: string, options: CommandOptions, url = repoOf(module)): Promise<string> {
	const dir = await fetchModule(modulesDir, module, options, url)
	const commit = (
		await moduleGit(dir, ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`], options).catch(() => {
			throw new Error(`The module's repository has no tag ${tag}`)
		})
	).trim()
	const r = await run('git', ['-C', dir, ...SAFE_GIT, 'checkout', '--quiet', '--detach', commit], options)
	if (r.code !== 0) throw new Error(`Couldn't switch ${dir} to ${tag}. It may have changes you made yourself. Delete the folder and resume.\n${r.stderr.trim()}`)
	return dir
}

const commitOf = async (dir: string, ref: string): Promise<string | undefined> => {
	const r = await run('git', ['-C', dir, ...SAFE_GIT, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`])
	return r.code === 0 ? r.stdout.trim() : undefined
}

/**
 * A copy of the files at one commit (or tag), without git data. The clone stays as it is: a review of
 * another version may be using it.
 */
export async function copyVersion(modulesDir: string, module: string, ref: string, to: string, options: CommandOptions = {}, url = repoOf(module)): Promise<void> {
	if (existsSync(to)) return
	const clone = join(modulesDir, `companion-module-${module}`)
	const has = async () => existsSync(clone) && (await commitOf(clone, ref))
	if (!(await has())) await fetchModule(modulesDir, module, options, url)
	const commit = await has()
	if (!commit) throw new Error(`The module's repository no longer has ${ref}`)
	const half = `${to}.part`
	rmSync(half, { recursive: true, force: true })
	mkdirSync(half, { recursive: true })
	// An index of its own, so the clone's stays untouched.
	const own = { ...options, env: { ...(options.env ?? process.env), GIT_INDEX_FILE: `${half}.index` } }
	await moduleGit(clone, ['read-tree', commit], own)
	await moduleGit(clone, ['-c', 'core.symlinks=false', 'checkout-index', '--all', '--force', `--prefix=${half}/`], own)
	rmSync(`${half}.index`, { force: true })
	renameSync(half, to)
}

/** Where the last published version's tag points in the local copy, before fetching. */
export const knownTagCommit = (modulesDir: string, module: string, tag: string): Promise<string | undefined> => {
	const dir = join(modulesDir, `companion-module-${module}`)
	return existsSync(dir) ? commitOf(dir, `refs/tags/${tag}`) : Promise.resolve(undefined)
}

/**
 * The commit to compare with. A tag can be moved after its version was approved, and code that was
 * never reviewed would then not show up as a change. So the commit seen earlier wins over the tag.
 */
export async function baseline(dir: string, tag: string, seenEarlier: string | undefined): Promise<{ commit: string; warning?: string }> {
	const current = await commitOf(dir, `refs/tags/${tag}`)
	if (!current) throw new Error(`The module's repository has no tag ${tag}, the last published version`)
	if (!seenEarlier || seenEarlier === current) return { commit: current }
	const moved = `The tag ${tag} was moved from ${seenEarlier.slice(0, 7)} to ${current.slice(0, 7)} after it was published.`
	if (await commitOf(dir, seenEarlier)) return { commit: seenEarlier, warning: `${moved} This review compares with the earlier commit.` }
	return { commit: current, warning: `${moved} The earlier commit is gone, so changes between the two don't show up. Review the whole module.` }
}

export async function changedFiles(dir: string, from: string, to: string): Promise<string[]> {
	return (await moduleGit(dir, ['diff', '--name-only', '-z', `${from}..${to}`])).split('\0').filter(Boolean)
}

const MAX_LINES = 30

/** Copies the code from the submitted version, so a quote in the review is always word for word. */
export async function quote(dir: string, commit: string, where: CodeLocation): Promise<Evidence | undefined> {
	const file = where.file.replace(/^\.\//, '')
	if (!where.line || file.startsWith('/') || file.split('/').includes('..')) return undefined
	const r = await run('git', ['-C', dir, ...SAFE_GIT, 'show', '--no-textconv', `${commit}:${file}`])
	if (r.code !== 0 || r.stdout.includes('\0')) return undefined
	const lines = r.stdout.split('\n')
	const from = where.line
	if (from < 1 || from > lines.length) return undefined
	const to = Math.min(Math.max(where.endLine ?? from, from), lines.length, from + MAX_LINES - 1)
	const code = lines.slice(from - 1, to).join('\n')
	return code.trim() ? { file, line: from, endLine: to, code: code.replace(/\s+$/, '') } : undefined
}
