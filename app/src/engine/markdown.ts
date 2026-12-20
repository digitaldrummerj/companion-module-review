// Writes a review as markdown, and reads reviews that were written before this app.
import { randomUUID } from 'node:crypto'
import { applyFixes } from 'markdownlint'
import { lint } from 'markdownlint/sync'
import { describeTemplateLinks, templateLinks } from '../shared/templatelinks.ts'
import { SEVERITIES, aboutMissingFile, severityInfo } from '../shared/types.ts'
import type { Assumption, Evidence, Finding, LintIssue, Review, Severity, TemplateSource } from '../shared/types.ts'

const BLANK = /\n{3,}/g

/** GitHub's anchor for a heading: lowercase, only letters, digits, spaces, _ and -; each space becomes -. */
export const anchor = (heading: string): string =>
	heading
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\p{M} _-]/gu, '')
		.replace(/ /g, '-')

/** C1, C2, H1, … for the open findings, in the order they appear in the review. */
export function findingIds(findings: Finding[]): Map<string, string> {
	const ids = new Map<string, string>()
	for (const s of SEVERITIES) {
		if (!s.prefix) continue
		findings.filter((f) => f.status === 'open' && f.severity === s.id).forEach((f, i) => ids.set(f.uid, `${s.prefix}${i + 1}`))
	}
	return ids
}

export const isApproved = (review: Pick<Review, 'findings'>): boolean => !review.findings.some((f) => f.status === 'open' && severityInfo(f.severity).blocking)

const CLASSIFICATION = { new: '🆕 NEW', regression: '🔙 REGRESSION', 'pre-existing': '⚠️ PRE-EXISTING' } as const
const LANGUAGES: Record<string, string> = { ts: 'ts', tsx: 'tsx', mts: 'ts', cts: 'ts', js: 'js', mjs: 'js', cjs: 'js', json: 'json', yaml: 'yaml', yml: 'yaml', md: 'markdown', sh: 'bash' }

function fence(code: string, language: string): string {
	const longest = Math.max(2, ...[...code.matchAll(/`{3,}/g)].map((m) => m[0].length))
	const marks = '`'.repeat(longest + 1)
	return `${marks}${language}\n${code}\n${marks}`
}

function evidenceBlock(e: Evidence): string {
	if (!e.file) return fence(e.code, 'text')
	const language = LANGUAGES[e.file.split('.').pop() ?? ''] ?? 'text'
	const range = e.line ? `:${e.line}${e.endLine && e.endLine !== e.line ? `-${e.endLine}` : ''}` : ''
	const note = language === 'json' || language === 'markdown' || language === 'text' ? '' : language === 'yaml' || language === 'bash' ? `# ${e.file}${range}\n` : `// ${e.file}${range}\n`
	return fence(note + e.code, language)
}

function sourceLine(f: Finding): string {
	if (f.source.label) return f.source.label
	const rule = `[${f.ruleId}](../../rules/${f.ruleId}.md)`
	switch (f.source.kind) {
		case 'script':
			return `🤖 ${rule} (scripted check)`
		case 'manual':
			return '👤 reviewer'
		case 'follow-up':
		case 'ai':
		case 'imported': {
			const state = f.verification === 'verified' ? ' — verified' : f.verification === 'uncertain' || f.verification === 'failed' ? ' — ⚠️ needs your check' : ''
			return `🔎 ${rule}${state}`
		}
	}
}

export function sourceLinks(f: Finding, base: string | null | undefined): string {
	return f.locations
		.map((l) => {
			const label = `${l.file}${l.line ? `:${l.line}${l.endLine && l.endLine !== l.line ? `-${l.endLine}` : ''}` : ''}`
			if (!base || l.file.startsWith('/') || aboutMissingFile(f)) return `\`${label}\``
			const lines = l.line ? `#L${l.line}${l.endLine && l.endLine !== l.line ? `-L${l.endLine}` : ''}` : ''
			return `[\`${label}\`](${base}/${l.file.split('/').map(encodeURIComponent).join('/')}${lines})`
		})
		.join(', ')
}

/** A label on its own line when the text starts with a block, next to the text otherwise. */
function labelled(label: string, value: string): string {
	const v = value.trim()
	if (!v) return ''
	return /^(```|~~~|[-*] |\d+\. |\||>)/.test(v) ? `**${label}:**\n\n${v}` : `**${label}:** ${v}`
}

/** Links to other findings are kept as #uid:… so they survive renumbering. */
function resolveLinks(text: string, review: Review, ids: Map<string, string>): string {
	return text.replace(/\[([^\]]*)\]\(#uid:([\w-]+)\)/g, (_all, label: string, uid: string) => {
		const f = review.findings.find((x) => x.uid === uid)
		const id = ids.get(uid)
		if (!f || !id) return label
		return `[${label.replace(/^(NR|C|H|M|L|N)\d+/, id)}](#${anchor(`${id}: ${f.title}`)})`
	})
}

function findingBlock(f: Finding, review: Review, ids: Map<string, string>): string {
	const head = `### ${ids.get(f.uid)}: ${f.title}`
	if (f.body !== undefined) return `${head}\n\n${f.body}`
	const blocking = severityInfo(f.severity).blocking
	const assumptions = review.assumptions.map((a, i) => (a.findings.includes(f.uid) ? `A${i + 1}` : '')).filter(Boolean)
	const templates = templateLinks(f, review.facts)
	const meta = [
		`- **Source:** ${sourceLine(f)}`,
		f.classification && `- **Classification:** ${CLASSIFICATION[f.classification]}`,
		f.locations.length > 0 && `- **File:** ${sourceLinks(f, review.facts?.sourceLinkBase)}`,
		templates.length > 0 && `- **Template:** ${describeTemplateLinks(templates)}`,
		assumptions.length > 0 && `- **Assumptions:** [${assumptions.join(', ')}](#-assumptions-to-confirm)`,
	]
	const showEvidence = f.evidence.length > 0 && (blocking || f.source.kind !== 'ai')
	return [
		head,
		meta.filter(Boolean).join('\n'),
		labelled('What goes wrong', f.whatGoesWrong),
		labelled('Why it happens', f.whyItHappens),
		showEvidence && `**Evidence:**\n\n${f.evidence.map(evidenceBlock).join('\n\n')}`,
		blocking && labelled('Confirm by', f.confirmBy),
		labelled('Fix', f.howToFix),
	]
		.filter(Boolean)
		.join('\n\n')
}

const sentence = (s: string) => s.replace(/([^.!?:])$/, '$1.')

const noteText = (f: Finding, review: Review): string => {
	if (f.body !== undefined) return f.body
	const more = f.source.kind === 'script' ? '' : f.whatGoesWrong.replace(/\s+/g, ' ').trim()
	const text = more ? `${sentence(f.title)} ${more}` : f.title
	const templates = templateLinks(f, review.facts)
	return templates.length > 0 ? `${sentence(text)} Template: ${describeTemplateLinks(templates)}.` : text
}

const PRIOR = { fixed: 'fixed', 'still-open': 'still open', 'no-longer-applies': 'no longer applies', 'cannot-tell': "couldn't be checked" } as const

const cell = (s: string) =>
	s
		.replace(/\s+/g, ' ')
		.replace(/(?<!\\)\|/g, '\\|')
		.trim()

const atCommit = (label: string, source: TemplateSource | undefined) => (source ? `[${label}](${source.repo}/tree/${source.commit})` : label)

function metaTable(review: Review): string {
	if (review.imported) return review.imported.meta.trim()
	const f = review.facts
	const repo = f?.repoWebUrl
	const rows: [string, string | false | undefined | null][] = [
		['Module', `\`companion-module-${review.module}\``],
		['Version', review.tag],
		['Release', review.newModule ? 'New module — never published' : `Update — last published ${review.previousTag}`],
		['API', f && `${f.apiLevel} (base ${f.baseVersion ?? 'unknown'}, ${f.baseVersionSource ?? 'package.json'})${f.minCompanion ? ` — requires Companion ${f.minCompanion}+` : ''}`],
		[
			'Template',
			f?.template &&
				`${atCommit(`\`${f.template.name}\` @ \`${f.template.sha}\``, f.template.source)} (${f.template.date}${f.template.pinned ? ', pinned' : ''})${f.yarnrcTemplate ? ` · \`.yarnrc.yml\` from ${atCommit(`\`${f.yarnrcTemplate.name}\` @ \`${f.yarnrcTemplate.sha}\``, f.yarnrcTemplate.source)} (${f.yarnrcTemplate.date})` : ''}`,
		],
		[
			'Scope',
			review.scope === 'tag'
				? review.previousTag
					? `Changes since ${review.previousTag}`
					: 'Whole module (first release)'
				: review.scope === 'module'
					? 'Whole module; new and older problems are not told apart'
					: 'Whole module',
		],
		['Commit', f?.reviewCommit && (repo ? `[\`${f.reviewCommit.slice(0, 7)}\`](${repo}/tree/${f.reviewCommit})` : `\`${f.reviewCommit.slice(0, 7)}\``)],
		['Follow-up to', review.followUp && `[${review.followUp.tag} review](${review.followUp.file}) (${review.followUp.date}, ${review.followUp.verdict})`],
		['Review date', review.createdAt.slice(0, 10)],
	]
	return ['| Field | Value |', '| --- | --- |', ...rows.filter(([, v]) => v).map(([k, v]) => `| **${k}** | ${cell(v as string)} |`)].join('\n')
}

export function renderReview(review: Review): string {
	const ids = findingIds(review.findings)
	const open = review.findings.filter((f) => f.status === 'open')
	const link = (f: Finding) => `[${ids.get(f.uid)}: ${f.title}](#${anchor(`${ids.get(f.uid)}: ${f.title}`)})`
	const item = (f: Finding) => `- [${f.done ? 'x' : ' '}] ${link(f)}`
	const numbered = SEVERITIES.filter((s) => s.prefix).flatMap((s) => open.filter((f) => f.severity === s.id))
	const blocking = numbered.filter((f) => severityInfo(f.severity).blocking)
	const rest = numbered.filter((f) => !severityInfo(f.severity).blocking)
	const notes = open.filter((f) => f.severity === 'note')
	const topNotes = notes.filter((f) => f.noteAtTop)
	const endNotes = notes.filter((f) => !f.noteAtTop).map((f) => `- ${noteText(f, review)}`)
	if (review.followUp && review.followUp.findings.length > 0) {
		endNotes.push(
			`- Findings of the ${review.followUp.tag} review:`,
			...review.followUp.findings.map((p) => {
				const now = p.findingUid && ids.get(p.findingUid) ? ` (now ${ids.get(p.findingUid)})` : ''
				return `  - ${p.id}: ${PRIOR[p.status]}${now}. ${p.explanation}`
			}),
		)
	}
	// An assumption only matters while a finding still depends on it.
	const assumptions = review.assumptions.map((a) => ({ ...a, findings: a.findings.filter((uid) => ids.has(uid)) })).filter((a) => a.findings.length > 0)
	const shown: Review = { ...review, assumptions }

	const issues = [
		blocking.length > 0 && `### Blocking\n\n${blocking.map(item).join('\n')}`,
		rest.length > 0 && `### Non-blocking\n\n${rest.map(item).join('\n')}`,
		(topNotes.length > 0 || endNotes.length > 0) &&
			`### Notes\n\n${[...topNotes.map((f) => `- ${noteText(f, review)}`), ...(endNotes.length > 0 ? ['- [📝 Additional Notes](#-additional-notes)'] : [])].join('\n')}`,
	].filter(Boolean)

	const parts = [
		`# ${review.imported?.title ?? `Review: companion-module-${review.module} ${review.tag}${review.followUp ? ` (follow-up to the ${review.followUp.tag} review)` : ''}`}`,
		metaTable(review),
		`## Verdict: ${isApproved(review) ? '✅ Approved' : '❌ Changes Required'}`,
		assumptions.length > 0 &&
			"## ❓ Assumptions\n\nSome findings depend on assumptions the reviewers couldn't check. They're listed in [❓ Assumptions to Confirm](#-assumptions-to-confirm) at the end of this review.",
		issues.length > 0 && `## 📋 Issues\n\n${issues.join('\n\n')}`,
		...SEVERITIES.filter((s) => s.prefix).map((s) => {
			const list = open.filter((f) => f.severity === s.id)
			return list.length > 0 && `## ${s.heading}\n\n${list.map((f) => findingBlock(f, shown, ids)).join('\n\n')}`
		}),
		...(review.imported?.extraSections ?? []),
		endNotes.length > 0 && `## 📝 Additional Notes\n\n${endNotes.join('\n')}`,
		assumptions.length > 0 &&
			`## ❓ Assumptions to Confirm\n\n| # | Assumption | Based on | Affects |\n| --- | --- | --- | --- |\n${assumptions
				.map(
					(a, i) =>
						`| A${i + 1} | ${cell(a.text)} | ${cell(a.basedOn)} | ${a.findings.map((uid) => `[${ids.get(uid)}](#${anchor(`${ids.get(uid)}: ${review.findings.find((f) => f.uid === uid)!.title}`)})`).join(', ')} |`,
				)
				.join('\n')}`,
	]
	return fixLint(`${resolveLinks(parts.filter(Boolean).join('\n\n'), review, ids).replace(/[ \t]+$/gm, '')}\n`)
}

// ── Lint: the same rules as .markdownlint.jsonc in the repo ──────────────────

const LINT_CONFIG = { default: true, MD013: false, MD010: { code_blocks: false }, MD060: { style: 'compact' } } as const

const lintErrors = (text: string) => lint({ strings: { review: text }, config: LINT_CONFIG }).review ?? []

export const fixLint = (text: string): string => applyFixes(text, lintErrors(text))

export const lintReview = (text: string): LintIssue[] =>
	lintErrors(text).map((e) => ({ line: e.lineNumber, rule: e.ruleNames[0] ?? '', message: `${e.ruleDescription}${e.errorDetail ? `: ${e.errorDetail}` : ''}` }))

// ── Reading older reviews ────────────────────────────────────────────────────

interface Section {
	heading: string
	text: string
}

/** Splits on headings of one level, leaving code blocks alone. */
function split(text: string, level: string): { before: string; sections: Section[] } {
	const before: string[] = []
	const sections: { heading: string; lines: string[] }[] = []
	let marks = ''
	for (const line of text.split(/\r?\n/)) {
		const f = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
		if (f && !marks) marks = f
		else if (f && f[0] === marks[0] && f.length >= marks.length) marks = ''
		if (!marks && line.startsWith(`${level} `)) sections.push({ heading: line.slice(level.length + 1).trim(), lines: [] })
		else (sections.at(-1)?.lines ?? before).push(line)
	}
	const clean = (lines: string[]) =>
		lines
			.filter((l) => !/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l))
			.join('\n')
			.replace(BLANK, '\n\n')
			.trim()
	return { before: clean(before), sections: sections.map((s) => ({ heading: s.heading, text: clean(s.lines) })) }
}

export interface ParsedReview {
	title: string
	meta: string
	approved: boolean
	findings: Finding[]
	assumptions: Assumption[]
	extraSections: string[]
	/** The id each finding had in the file. */
	ids: Map<string, string>
	/** Sections that look like findings but couldn't be read as such. */
	problems: string[]
}

const sectionSeverity = (heading: string): Severity | undefined => SEVERITIES.find((s) => s.prefix && heading.replace(/️/g, '').startsWith(s.heading.split(' ')[0]!))?.id

export function parseReview(markdown: string): ParsedReview {
	const { before, sections } = split(markdown, '##')
	const title = /^# (.+)$/m.exec(before)?.[1]?.trim() ?? 'Review'
	const out: ParsedReview = {
		title,
		meta: before.replace(/^# .+$/m, '').trim(),
		approved: sections.some((s) => /^Verdict/i.test(s.heading) && `${s.heading} ${s.text}`.includes('✅')),
		findings: [],
		assumptions: [],
		extraSections: [],
		ids: new Map(),
		problems: [],
	}
	const anchors = new Map<string, string>()
	const note = (body: string, atTop: boolean): Finding => ({ ...blank(), severity: 'note', body, ...(atTop ? { noteAtTop: true } : {}) })

	for (const s of sections) {
		const severity = sectionSeverity(s.heading)
		if (severity) {
			const { before: loose, sections: blocks } = split(s.text, '###')
			if (loose) out.problems.push(`Text under "${s.heading}" that isn't part of a finding`)
			for (const b of blocks) {
				const m = /^(NR|C|H|M|L|N)(\d+)\s*[:.—–-]\s*(.+)$/.exec(b.heading)
				if (!m) {
					out.problems.push(`"${b.heading}" has no finding id`)
					continue
				}
				const f: Finding = { ...blank(), severity, title: m[3]!.trim(), body: b.text }
				out.findings.push(f)
				out.ids.set(f.uid, `${m[1]}${m[2]}`)
				anchors.set(anchor(b.heading), f.uid)
			}
		} else if (s.heading.includes('Issues')) {
			const notes = split(s.text, '###').sections.find((x) => x.heading === 'Notes')
			for (const item of listItems(notes?.text ?? '')) if (!item.includes('#-additional-notes')) out.findings.push(note(item, true))
		} else if (/Additional Notes/.test(s.heading)) {
			for (const item of listItems(s.text)) out.findings.push(note(item, false))
		} else if (!/^Verdict/i.test(s.heading) && !s.heading.includes('❓')) out.extraSections.push(`## ${s.heading}\n\n${s.text}`)
	}
	const relink = (text: string) => text.replace(/\]\(#([^)]+)\)/g, (all, a: string) => (anchors.has(a) ? `](#uid:${anchors.get(a)})` : all))
	for (const f of out.findings) f.body = relink(f.body!)
	out.extraSections = out.extraSections.map(relink)

	const table = sections.find((s) => /Assumptions to Confirm/.test(s.heading))
	for (const line of table?.text.split('\n') ?? []) {
		const cells = line.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
		if (!/^A\d+$/.test(cells[1] ?? '')) continue
		out.assumptions.push({
			uid: randomUUID(),
			text: cells[2] ?? '',
			basedOn: cells[3] ?? '',
			findings: [...(cells[4] ?? '').matchAll(/\(#([^)]+)\)/g)].map((m) => anchors.get(m[1]!)).filter((x): x is string => !!x),
		})
	}
	return out
}

const listItems = (text: string): string[] => {
	const items: string[] = []
	for (const line of text.split('\n')) {
		if (/^- /.test(line)) items.push(line.slice(2))
		else if (items.length > 0 && line.trim()) items[items.length - 1] += `\n${line}`
	}
	return items
}

const blank = (): Finding => ({
	uid: randomUUID(),
	ruleId: 'open/unlisted',
	severity: 'medium',
	title: '',
	whatGoesWrong: '',
	whyItHappens: '',
	howToFix: '',
	confirmBy: '',
	locations: [],
	evidence: [],
	source: { kind: 'imported' },
	verification: 'not-needed',
	status: 'open',
})

/** The labelled parts of an older finding, for carrying it over into a follow-up review. */
export function splitBody(body: string): { whatGoesWrong: string; whyItHappens: string; howToFix: string; scripted: boolean; files: string[] } {
	const part = (label: string) =>
		new RegExp(`^\\*\\*${label}[^*\\n]*\\*\\*:?[ \\t]*([\\s\\S]*?)(?=^\\*\\*(?:What goes wrong|Why it happens|Evidence|Confirm by|Fix|Maintainer response)|$(?![\\s\\S]))`, 'm')
			.exec(body)?.[1]
			?.trim() ?? ''
	return {
		whatGoesWrong: part('What goes wrong') || body.replace(/^- \*\*.*$/gm, '').trim(),
		whyItHappens: part('Why it happens'),
		howToFix: part('Fix'),
		scripted: /\*\*Source:\*\*\s*🤖/.test(body),
		files: [...(/^- \*\*Files?:\*\*(.*)$/m.exec(body)?.[1] ?? '').matchAll(/`([^`]+?)(?::[\d,\s-]+)?`/g)].map((m) => m[1]!),
	}
}
