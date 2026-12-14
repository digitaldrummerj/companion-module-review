// The scripted checks: what they find is certain, so nobody has to verify it.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { EffectiveRule, Finding, ModuleFacts, Severity } from '../shared/types.ts'
import { moduleGit, run, runOk } from './command.ts'
import type { CommandOptions } from './command.ts'
import { matchesGlob, ruleForCheck } from './rules.ts'
import { buildEnv, sandboxed } from './sandbox.ts'

/** One result of a check script, before a rule turns it into a finding. */
export interface Hit {
	check: string
	severity: Severity
	file: string
	message: string
	line?: number
	code?: string
}

// ── The template validator ───────────────────────────────────────────────────

interface ValidatorOutput {
	templateDir: string
	templateFreshness: { status: string; checks: { leaf: string; status: string; message: string }[] }
	templateRevision: { leaf: string; sha: string; shortSha: string; committedAt: string; pinned: boolean }
	yarnrcTemplate: { leaf: string; shortSha: string; committedAt: string } | null
	findings: { id: string; severity: 'Critical' | 'High' | 'Medium' | 'Info'; file: string; message: string }[]
}

export interface TemplateCheck {
	hits: Hit[]
	templateDir: string
	freshness: string
	freshnessMessage: string
	warnings: string[]
	template: NonNullable<ModuleFacts['template']>
	yarnrcTemplate?: NonNullable<ModuleFacts['yarnrcTemplate']>
}

const ABOUT_THE_WORKSPACE = new Set(['TEMPLATE-STALE', 'TEMPLATE-UNVERIFIED'])
const ACCEPTED = new Set(['TSCONFIG-DEV-SCOPE', 'ESLINT-TEST-SCOPE', 'ESLINT-EXTENDS'])
const SEVERITY: Record<string, Severity> = { Critical: 'critical', High: 'high', Medium: 'medium', Info: 'note' }

export async function checkTemplate(scripts: string, moduleDir: string, tag: string, newModule: boolean, options: CommandOptions): Promise<TemplateCheck> {
	const args = ['-NoProfile', '-File', join(scripts, 'validate-template.ps1'), '-ModuleDir', moduleDir, '-ExpectedVersion', tag, '-Json']
	if (newModule) args.push('-NewModule')
	const r = await run('pwsh', args, options)
	let out: ValidatorOutput
	try {
		out = JSON.parse(r.stdout) as ValidatorOutput
	} catch {
		throw new Error(`The template check didn't run: ${(r.stderr || r.stdout).trim().slice(-600)}`)
	}
	const rev = out.templateRevision
	const raw = out.findings.map((f): Hit => ({ check: f.id, severity: SEVERITY[f.severity] ?? 'note', file: f.file, message: f.message }))
	return {
		hits: raw.filter((h) => !ABOUT_THE_WORKSPACE.has(h.check) && !ACCEPTED.has(h.check) && h.check !== 'TEMPLATE-COVERAGE'),
		templateDir: out.templateDir,
		freshness: out.templateFreshness.status,
		freshnessMessage: out.templateFreshness.checks.filter((c) => c.status !== 'fresh' && c.status !== 'pinned').map((c) => `${c.leaf}: ${c.message}`).join('; '),
		warnings: raw.filter((h) => h.check === 'TEMPLATE-COVERAGE').map((h) => `The template has a file the validator has no rule for: ${h.file}`),
		template: { name: rev.leaf, sha: rev.shortSha, date: rev.committedAt, pinned: rev.pinned, dir: out.templateDir },
		yarnrcTemplate: out.yarnrcTemplate ? { name: out.yarnrcTemplate.leaf, sha: out.yarnrcTemplate.shortSha, date: out.yarnrcTemplate.committedAt } : undefined,
	}
}

// ── Second looks: differences that reviewers accept ──────────────────────────

/** Reads a file of the module, but never through a link to somewhere else. */
function readModuleFile(dir: string, file: string): string | undefined {
	const path = join(dir, file)
	if (!existsSync(path) || !lstatSync(path).isFile()) return undefined
	return readFileSync(path, 'utf8')
}

const entries = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))

/**
 * .prettierignore: lines for files that aren't in the repository (build output, generated files)
 * are fine, and so is everything the module's settings allow.
 */
export function refinePrettierignore(hit: Hit, module: string, template: string, trackedFiles: string[], allow: string[]): Hit | undefined {
	const have = entries(module)
	const want = entries(template)
	const isTracked = (entry: string) => {
		const glob = entry.replace(/^\//, '').replace(/\/$/, '')
		const anchored = entry.startsWith('/') || glob.includes('/')
		return trackedFiles.some((f) => [glob, `${glob}/**`].some((g) => matchesGlob(f, anchored ? g : `**/${g}`)))
	}
	const missing = want.filter((e) => !have.includes(e) && !allow.includes(e))
	const extra = have.filter((e) => !want.includes(e) && !allow.includes(e) && isTracked(e))
	if (missing.length === 0 && extra.length === 0) return undefined
	const parts = [
		missing.length > 0 && `Missing lines from the template: ${missing.map((e) => `\`${e}\``).join(', ')}`,
		extra.length > 0 && `Extra lines that hide files in the repository: ${extra.map((e) => `\`${e}\``).join(', ')}`,
	]
	return { ...hit, message: parts.filter(Boolean).join('. ') }
}

const stepStart = /^\s*- /
/** The lines of a workflow that run, without what only matters in the template repository. */
export function workflowLines(text: string): string[] {
	const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'))
	const out: string[] = []
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]!
		if (stepStart.test(line)) {
			const indent = line.search(/\S/)
			let end = i + 1
			while (end < lines.length && lines[end]!.search(/\S/) > indent) end++
			const step = lines.slice(i, end).join('\n')
			if (/if:.*[^!]contains\(github\.repository, 'companion-module-template-'\)/.test(step)) {
				i = end - 1
				continue
			}
		}
		if (/^\s*if:.*!contains\(github\.repository, 'companion-module-template-'\)\s*\}\}\s*$/.test(line)) continue
		out.push(line.replace(/\s+#.*$/, '').trim())
	}
	return out
}

export function onlyTemplateGuardDiffers(module: string, template: string): boolean {
	return workflowLines(module).join('\n') === workflowLines(template).join('\n')
}

export async function refineHits(hits: Hit[], moduleDir: string, templateDir: string, rules: EffectiveRule[]): Promise<Hit[]> {
	let tracked: string[] | undefined
	const out: Hit[] = []
	for (const hit of hits) {
		const allow = ruleForCheck(rules, hit.check, hit.file)?.setting?.allow ?? []
		if (hit.check === 'CONFIG-DIFF' && (hit.file === '.prettierignore' || hit.file.startsWith('.github/workflows/'))) {
			const module = readModuleFile(moduleDir, hit.file)
			const template = readModuleFile(templateDir, hit.file)
			if (module !== undefined && template !== undefined) {
				if (hit.file === '.prettierignore') {
					tracked ??= (await moduleGit(moduleDir, ['ls-files'])).split('\n').filter(Boolean)
					const refined = refinePrettierignore(hit, module, template, tracked, allow)
					if (refined) out.push(refined)
					continue
				}
				if (onlyTemplateGuardDiffers(module, template)) continue
			}
		} else if (allow.length > 0 && allow.some((a) => hit.message.includes(a) || hit.file === a)) continue
		out.push(hit)
	}
	return out
}

// ── Build, lint and tests ────────────────────────────────────────────────────

const tail = (text: string, lines = 30) =>
	// eslint-disable-next-line no-control-regex
	text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').trim().split('\n').slice(-lines).join('\n')

/** Hides the reviewer's own folders in output that ends up in a public review. */
export const withoutLocalPaths = (text: string, moduleDir: string, home = process.env.HOME ?? ''): string => {
	let out = text.replaceAll(moduleDir, '.')
	if (home) out = out.replaceAll(home, '~')
	return out
}

export interface BuildResult {
	hits: Hit[]
	ran: string[]
}

export interface BuildPlace {
	/** Folder for this build only. Holds the copy of the module and its home folder. */
	dir: string
	/** Where the copy of the installed packages goes. Outside dir, so the build can't change it. */
	packagesDir: string
	/** Port of this app, which the build must not reach. */
	appPort?: number
}

/** Removes everything that isn't a plain file of its own: links, devices, and second names of other files. */
export function keepPlainFiles(dir: string): void {
	for (const entry of readdirSync(dir)) {
		const path = join(dir, entry)
		const s = lstatSync(path)
		if (s.isDirectory()) keepPlainFiles(path)
		else if (!s.isFile() || s.nlink > 1) rmSync(path, { force: true })
	}
}

/**
 * Builds a copy of the submitted files, never the clone itself. The copy has no git data, so the
 * module's code can't leave anything behind that a later git command or check would trust.
 */
export async function buildModule(moduleDir: string, place: BuildPlace, facts: Pick<ModuleFacts, 'language'>, options: CommandOptions, onActivity: (text: string) => void): Promise<BuildResult> {
	onActivity('Copying the files')
	rmSync(place.dir, { recursive: true, force: true })
	mkdirSync(place.dir, { recursive: true })
	const dir = realpathSync(place.dir)
	const copy = join(dir, 'module')
	const home = join(dir, 'home')
	mkdirSync(copy)
	mkdirSync(home)
	await moduleGit(moduleDir, ['-c', 'core.symlinks=false', 'checkout-index', '--all', '--force', `--prefix=${copy}/`], options)

	const pkg = JSON.parse(readModuleFile(copy, 'package.json') ?? '{}') as { scripts?: Record<string, string>; dependencies?: Record<string, string> }
	const hits: Hit[] = []
	const ran: string[] = []
	const yarn = async (label: string, args: string[], check: string, severity: Severity): Promise<boolean> => {
		onActivity(label)
		ran.push(args.join(' '))
		const [command, all] = sandboxed('yarn', args, dir, place.appPort)
		const r = await run(command, all, { ...options, cwd: copy, env: buildEnv(home) })
		if (r.code === 0) return true
		hits.push({ check, severity, file: 'package.json', message: `\`yarn ${args.join(' ')}\` fails`, code: withoutLocalPaths(withoutLocalPaths(tail(r.output), copy), home) })
		return false
	}
	if (!(await yarn('Installing packages', ['install', '--immutable'], 'BUILD-INSTALL', 'critical'))) return { hits, ran }
	onActivity('Copying the packages for Claude')
	const names = Object.keys(pkg.dependencies ?? {}).filter((n) => /^(@[\w.-]+\/)?\w[\w.-]*$/.test(n) && existsSync(join(copy, 'node_modules', n)))
	rmSync(place.packagesDir, { recursive: true, force: true })
	if (names.length > 0) {
		// Packed inside the sandbox: whatever the module's code puts in place of a package, private files stay out of reach.
		const archive = join(dir, 'packages.tar')
		const [command, all] = sandboxed('/usr/bin/tar', ['-cf', archive, '--exclude', 'node_modules/*/node_modules', '-C', copy, ...names.map((n) => `node_modules/${n}`)], dir, place.appPort)
		const packed = await run(command, all, { ...options, cwd: copy, env: buildEnv(home) })
		if (packed.code === 0) {
			mkdirSync(place.packagesDir, { recursive: true })
			await runOk('tar', ['-xf', archive, '-C', place.packagesDir, '--strip-components', '1'], options)
			keepPlainFiles(place.packagesDir)
		}
		rmSync(archive, { force: true })
	}
	await yarn('Building', ['package'], 'BUILD-PACKAGE', 'critical')
	if (facts.language === 'TS' && pkg.scripts?.lint) await yarn('Running the lint check', ['lint'], 'LINT', 'high')
	const test = pkg.scripts?.test
	if (test && !/no test specified/.test(test)) await yarn('Running the tests', ['test'], 'TEST-FAIL', 'high')
	return { hits, ran }
}

// ── From hits to findings ────────────────────────────────────────────────────

const fill = (text: string, hits: Hit[]) => {
	const files = [...new Set(hits.map((h) => h.file).filter(Boolean))]
	return text
		.replaceAll('{file}', files[0] ? basename(files[0]) === files[0] ? files[0] : basename(files[0]) : 'A file')
		.replaceAll('{files}', files.join(', '))
		.replaceAll('{count}', String(hits.length))
}

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function findingsFromHits(hits: Hit[], rules: EffectiveRule[]): { findings: Finding[]; unknown: Hit[]; off: Hit[] } {
	const unknown: Hit[] = []
	const off: Hit[] = []
	const groups = new Map<string, { rule: EffectiveRule; severity: Severity; hits: Hit[] }>()
	for (const hit of hits) {
		const rule = ruleForCheck(rules.filter((r) => r.check === 'script'), hit.check, hit.file)
		if (!rule) {
			unknown.push(hit)
			continue
		}
		if (!rule.on) {
			off.push(hit)
			continue
		}
		const severity = rule.severity === 'varies' ? hit.severity : rule.severity
		const key = rule.combine ? `${rule.id}|${severity}` : `${rule.id}|${severity}|${hit.file}`
		const group = groups.get(key)
		if (group) group.hits.push(hit)
		else groups.set(key, { rule, severity, hits: [hit] })
	}
	const findings = [...groups.values()].map(({ rule, severity, hits: found }): Finding => {
		const list = found.map((h) => `- ${h.file && !h.message.includes(h.file) && found.length > 1 ? `\`${h.file}\`: ` : ''}${h.message}`)
		const locations = [...new Map(found.filter((h) => h.file).map((h) => [`${h.file}:${h.line ?? ''}`, { file: h.file, ...(h.line ? { line: h.line } : {}) }])).values()]
		return {
			uid: randomUUID(),
			ruleId: rule.id,
			severity,
			...(rule.id.startsWith('language/commit-messages') ? { noteAtTop: true } : {}),
			title: upperFirst(fill(rule.headline!, found)),
			whatGoesWrong: rule.sections.whatGoesWrong ?? '',
			whyItHappens: list.length === 1 ? list[0]!.slice(2) : `The check found:\n\n${list.join('\n')}`,
			howToFix: rule.sections.howToFix ?? '',
			confirmBy: '',
			locations: severity === 'note' ? [] : locations,
			evidence: found.filter((h) => h.code).map((h) => ({ file: '', code: h.code! })),
			source: { kind: 'script', detail: found[0]!.check },
			verification: 'not-needed',
			status: 'open',
		}
	})
	return { findings, unknown, off }
}

// ── Facts about the module ───────────────────────────────────────────────────

export interface ScanHint {
	id: string
	file: string
	line: number
	message: string
	verify: string
	code: string | null
}

export async function readFacts(scripts: string, moduleDir: string, tag: string, options: CommandOptions): Promise<{ facts: ModuleFacts; hints: ScanHint[]; warnings: string[] }> {
	const r = await run('pwsh', ['-NoProfile', '-File', join(scripts, 'module-facts.ps1'), '-ModuleDir', moduleDir, '-GitTag', tag, '-SkipTemplateCheck', '-Json'], options)
	let raw: Record<string, unknown> & { apiScan?: { hints: ScanHint[]; truncated: boolean; count: number; error: string | null } }
	try {
		raw = JSON.parse(r.stdout) as typeof raw
	} catch {
		throw new Error(`Couldn't read the module's facts: ${(r.stderr || r.stdout).trim().slice(-600)}`)
	}
	const warnings: string[] = []
	if (raw.apiScan?.error) warnings.push(`The API scan didn't run: ${raw.apiScan.error}`)
	if (raw.apiScan?.truncated) warnings.push(`The API scan found ${raw.apiScan.count} places and only passes on the first 50.`)
	const list = (v: unknown) => (Array.isArray(v) ? (v as string[]) : v ? [v as string] : [])
	return {
		facts: {
			language: raw.language as 'TS' | 'JS',
			apiLevel: String(raw.apiLevel),
			baseVersion: (raw.baseVersion as string | null) ?? null,
			baseVersionSource: (raw.baseVersionSource as string | null) ?? null,
			apiAmbiguous: raw.apiAmbiguous === true,
			minCompanion: (raw.minCompanion as string | null) ?? null,
			protocols: list(raw.protocols),
			srcFiles: list(raw.srcFiles),
			repoWebUrl: (raw.repoWebUrl as string | null) ?? null,
			reviewCommit: (raw.reviewCommit as string | null) ?? null,
			sourceLinkBase: (raw.sourceLinkBase as string | null) ?? null,
		},
		hints: raw.apiScan?.hints ?? [],
		warnings,
	}
}
