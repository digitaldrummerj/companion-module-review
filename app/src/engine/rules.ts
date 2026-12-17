import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { parse as parseYaml } from 'yaml'
import { isSeverity } from '../shared/types.ts'
import type { CheckKind, Dismissal, EffectiveRule, ModuleFacts, Rule, RuleApplies, RuleSections, RuleSetting, RuleSettingsFile, RuleSource } from '../shared/types.ts'
import { inRange } from '../shared/versions.ts'

const SECTION_NAMES: Record<string, keyof RuleSections> = {
	'what goes wrong': 'whatGoesWrong',
	bad: 'bad',
	good: 'good',
	'not a finding': 'notAFinding',
	'how to check': 'howToCheck',
	'how to fix': 'howToFix',
}
const KEYS = new Set(['title', 'severity', 'check', 'group', 'applies', 'covers', 'from', 'headline', 'combine', 'off-by-default'])
const APPLIES_KEYS = new Set(['api', 'language', 'release', 'version', 'protocols'])

export class RuleError extends Error {}

/** rules/lifecycle/001-destroy-stops-everything.md */
const FILE = /^rules\/(.+)\/(\d{3,})-([^/]+)\.md$/

export function parseRule(file: string, text: string): Rule {
	const fail = (why: string): never => {
		throw new RuleError(`${file}: ${why}`)
	}
	const [, folder, number, name] = FILE.exec(file) ?? fail('the file name needs a number of three digits first, like 001-name.md')
	const id = `${folder}/${name}`
	const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text)
	if (!m) return fail('needs frontmatter between --- lines')
	const front = (parseYaml(m[1]!) ?? {}) as Record<string, unknown>
	const body = m[2]!.trim()

	for (const key of Object.keys(front)) if (!KEYS.has(key)) fail(`unknown setting "${key}"`)
	const title = front.title
	if (typeof title !== 'string' || !title) return fail('needs a title')
	const severity = front.severity
	if (severity !== 'varies' && !isSeverity(severity)) return fail(`severity "${String(severity)}" is not one of the known ones`)
	const check = front.check as CheckKind
	if (!['script', 'ai', 'script-then-ai'].includes(check)) return fail('check must be script, ai or script-then-ai')
	const group = front.group as string | undefined
	if (check !== 'script' && !group) return fail('an AI rule needs a group')

	const applies = (front.applies ?? {}) as RuleApplies
	for (const key of Object.keys(applies)) if (!APPLIES_KEYS.has(key)) fail(`unknown "applies" setting "${key}"`)
	for (const range of [applies.api, applies.version]) {
		try {
			if (range !== undefined) inRange('1.0.0', String(range))
		} catch (e) {
			fail((e as Error).message)
		}
	}
	if (applies.api !== undefined) applies.api = String(applies.api)
	if (applies.version !== undefined) applies.version = String(applies.version)

	const rawFrom = front.from === undefined ? [] : Array.isArray(front.from) ? front.from : [front.from]
	const from = rawFrom.map((f): RuleSource => {
		if (typeof f === 'string') return { check: f }
		const src = f as { check?: string; files?: string | string[] }
		if (!src.check) return fail('every "from" entry needs a check')
		return { check: src.check, files: src.files === undefined ? undefined : ([] as string[]).concat(src.files) }
	})
	if (check !== 'ai' && from.length === 0) fail('a script rule needs "from": which script results it reports')

	const covers = (front.covers ?? (check === 'script' ? 'whole-module' : 'changed')) as Rule['covers']
	if (covers !== 'changed' && covers !== 'whole-module') fail('covers must be changed or whole-module')

	return {
		id,
		number: number!,
		category: id.split('/')[0]!,
		title,
		severity,
		check,
		group,
		applies,
		covers,
		from,
		headline: front.headline as string | undefined,
		combine: front.combine === true,
		offByDefault: front['off-by-default'] === true,
		sections: parseSections(body, fail),
		body,
		file,
	}
}

function parseSections(body: string, fail: (why: string) => never): RuleSections {
	const sections: RuleSections = {}
	let name: keyof RuleSections | undefined
	let lines: string[] = []
	let inFence = false
	const flush = () => {
		if (name) sections[name] = lines.join('\n').trim()
		lines = []
	}
	for (const line of body.split(/\r?\n/)) {
		if (/^\s*```/.test(line)) inFence = !inFence
		const heading = !inFence && /^## (.+)$/.exec(line)
		if (heading) {
			flush()
			name = SECTION_NAMES[heading[1]!.trim().toLowerCase()]
			if (!name) fail(`unknown section "## ${heading[1]}"`)
		} else lines.push(line)
	}
	flush()
	return sections
}

/** Every rule file, as "rules/<folder>/<file>". Folders starting with "_" and rules/modules are not rules. */
function ruleFiles(rulesDir: string): string[] {
	const files: string[] = []
	const walk = (dir: string) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const full = join(dir, entry.name)
			if (entry.isDirectory()) {
				if (dir === rulesDir && (entry.name === 'modules' || entry.name.startsWith('_'))) continue
				walk(full)
			} else if (entry.name.endsWith('.md') && entry.name !== 'README.md') {
				files.push(`rules/${relative(rulesDir, full).split(sep).join('/')}`)
			}
		}
	}
	walk(rulesDir)
	return files
}

/** Every rule, sorted by id. */
export const loadRules = (rulesDir: string): Rule[] =>
	ruleFiles(rulesDir)
		.map((file) => parseRule(file, readFileSync(join(rulesDir, file.slice('rules/'.length)), 'utf8')))
		.sort((a, b) => a.id.localeCompare(b.id))

/** The file of each rule, by its id. */
export function rulePaths(rulesDir: string): Map<string, string> {
	return new Map(
		ruleFiles(rulesDir).flatMap((file): [string, string][] => {
			const m = FILE.exec(file)
			return m ? [[`${m[1]}/${m[3]}`, file]] : []
		}),
	)
}

export interface RuleGroup {
	id: string
	title: string
	/** What this pass is for; opens its prompt. */
	intro: string
	/** May report problems that no rule covers. */
	openHunt: boolean
}

export function loadGroups(rulesDir: string): RuleGroup[] {
	const raw = parseYaml(readFileSync(join(rulesDir, 'groups.yml'), 'utf8')) as Record<string, { title: string; intro: string; 'open-hunt'?: boolean }>
	return Object.entries(raw).map(([id, g]) => ({ id, title: g.title, intro: g.intro.trim(), openHunt: g['open-hunt'] === true }))
}

// ── Settings ─────────────────────────────────────────────────────────────────

export const settingsPath = (rulesDir: string, module?: string | null): string => (module ? join(rulesDir, 'modules', `${module}.yml`) : join(rulesDir, 'settings.yml'))

export function parseSettings(text: string, file: string): RuleSettingsFile {
	const raw = (parseYaml(text) ?? {}) as { rules?: Record<string, RuleSetting> | null; dismissed?: Dismissal[] | null }
	const rules = raw.rules ?? {}
	for (const [id, setting] of Object.entries(rules)) {
		const s = setting?.severity as unknown
		// YAML 1.1 readers turn a bare off/on into a boolean; accept both.
		if (s === false) setting.severity = 'off'
		else if (s === true) setting.severity = 'on'
		else if (s !== undefined && s !== 'off' && s !== 'on' && !isSeverity(s)) {
			throw new RuleError(`${file}: "${String(s)}" is not a severity (rule ${id})`)
		}
	}
	return { rules, dismissed: raw.dismissed ?? [] }
}

export function loadSettings(rulesDir: string, module?: string | null): RuleSettingsFile {
	const file = settingsPath(rulesDir, module)
	if (!existsSync(file)) return { rules: {}, dismissed: [] }
	return parseSettings(readFileSync(file, 'utf8'), file)
}

export interface RuleTarget {
	facts: Pick<ModuleFacts, 'language' | 'apiLevel' | 'baseVersion' | 'protocols'>
	tag: string
	previousTag?: string | null
	newModule: boolean
}

/** Why a rule doesn't apply to this module, or undefined when it does. */
export function whyNotApplicable(applies: RuleApplies, target: RuleTarget): string | undefined {
	const api = target.facts.baseVersion ?? target.facts.apiLevel
	if (applies.api && !inRange(api, applies.api)) return `for API ${applies.api}; this module is on ${api}`
	if (applies.language && applies.language !== target.facts.language.toLowerCase()) return `for ${applies.language.toUpperCase()} modules`
	if (applies.release === 'new' && !target.newModule) return 'for modules that were never published'
	if (applies.release === 'update' && target.newModule) return 'for modules that were published before'
	if (applies.release === 'first-stable') {
		const before = !target.previousTag || inRange(target.previousTag, '<1.0.0')
		if (!inRange(target.tag, '>=1.0.0') || /^v?1\.0\.0-/.test(target.tag) || !before) return 'for the first version from 1.0.0 on'
	}
	if (applies.version && !inRange(target.tag, applies.version)) return `for versions ${applies.version}`
	if (applies.protocols && !applies.protocols.some((p) => target.facts.protocols.includes(p))) {
		return `for modules that use ${applies.protocols.join(' or ')}`
	}
	return undefined
}

/** Defaults, then settings.yml, then the module's own file. The last one that says something wins. */
export function resolveRules(rules: Rule[], everywhere: RuleSettingsFile, forModule: RuleSettingsFile, target?: RuleTarget): EffectiveRule[] {
	return rules.map((rule): EffectiveRule => {
		const a = everywhere.rules[rule.id]
		const b = forModule.rules[rule.id]
		const setting: RuleSetting | undefined =
			a || b
				? {
						...a,
						...b,
						allow: [...(a?.allow ?? []), ...(b?.allow ?? [])],
						note: [a?.note, b?.note].filter(Boolean).join('\n') || undefined,
					}
				: undefined
		const wanted = setting?.severity
		const on = wanted === 'off' ? false : wanted !== undefined ? true : !rule.offByDefault
		const notApplicable = target && whyNotApplicable(rule.applies, target)
		return {
			...rule,
			defaultSeverity: rule.severity,
			severity: wanted && wanted !== 'off' && wanted !== 'on' ? wanted : rule.severity,
			on: on && !notApplicable,
			offReason: !on ? (setting?.reason ?? (wanted === 'off' ? 'turned off' : 'off by default')) : notApplicable,
			settingFrom: b ? 'module' : a ? 'everywhere' : undefined,
			setting,
		}
	})
}

/** Glob with * (within a folder) and ** (across folders). */
export function matchesGlob(file: string, glob: string): boolean {
	const re = glob
		.split(/(\*\*\/|\*\*|\*)/)
		.map((part) => (part === '**/' ? '(?:.*/)?' : part === '**' ? '.*' : part === '*' ? '[^/]*' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')))
		.join('')
	return new RegExp(`^${re}$`).test(file)
}

/** The rule that reports a script result. File-specific sources win over general ones. */
export function ruleForCheck<T extends Rule>(rules: T[], check: string, file: string): T | undefined {
	const candidates = rules.filter((r) => r.from.some((f) => f.check === check))
	return candidates.find((r) => r.from.some((f) => f.check === check && f.files?.some((g) => matchesGlob(file, g)))) ?? candidates.find((r) => r.from.some((f) => f.check === check && !f.files))
}
