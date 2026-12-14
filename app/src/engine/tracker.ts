// reviews/TRACKER.md: one row per review, ⬜ until the feedback is sent, ✅ after.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { normalizeTag, sameTag } from '../shared/versions.ts'
import { writeFileSafely } from './store.ts'

export interface TrackerRow {
	sent: boolean
	module: string
	tag: string
	date: string
	/** Path of the review file, relative to reviews/. */
	file: string | null
}

const rowPattern = /^\|(?!\s*:?-{2,})(.*)\|\s*$/

function parseRow(line: string): TrackerRow | undefined {
	const cells = rowPattern
		.exec(line.trim())?.[1]
		?.split('|')
		.map((c) => c.trim())
	if (!cells || cells.length < 4 || cells[0] === 'Feedback Submitted') return undefined
	return { sent: cells[0]!.includes('✅'), module: cells[1]!, tag: cells[2]!, date: cells[3]!, file: /\]\(([^)]+)\)/.exec(cells[4] ?? '')?.[1] ?? null }
}

export const parseTracker = (text: string): TrackerRow[] =>
	text
		.split(/\r?\n/)
		.map(parseRow)
		.filter((r): r is TrackerRow => !!r)
export const readTracker = (file: string): TrackerRow[] => (existsSync(file) ? parseTracker(readFileSync(file, 'utf8')) : [])

const formatRow = (r: TrackerRow) => `| ${r.sent ? '✅' : '⬜'} | ${r.module} | ${r.tag} | ${r.date} | [review](${r.file}) |`

/** Adds the row, or replaces the one for the same review file. Every other line stays as it is. */
export function withRow(text: string, row: TrackerRow & { file: string }): string {
	const lines = text.replace(/\s+$/, '').split('\n')
	const at = lines.findIndex((l) => parseRow(l)?.file === row.file)
	if (at >= 0) lines[at] = formatRow(row)
	else lines.push(formatRow(row))
	return `${lines.join('\n')}\n`
}

export const withoutRow = (text: string, file: string): string =>
	`${text
		.replace(/\s+$/, '')
		.split('\n')
		.filter((l) => parseRow(l)?.file !== file)
		.join('\n')}\n`

export function changeTracker(file: string, change: (text: string) => string): void {
	const before = readFileSync(file, 'utf8')
	const after = change(before)
	if (after !== before) writeFileSafely(file, after)
}

export interface ReviewFile {
	module: string
	tag: string
	/** Relative to reviews/. */
	path: string
	/** ISO date and time from the file name. */
	at: string
}

/** review-<module>-<tag>-<YYYYMMDD>-<HHMMSS>.md; older files write the date with dashes. */
export function parseFileName(module: string, name: string): ReviewFile | undefined {
	const prefix = `review-${module}-`
	if (!name.startsWith(prefix)) return undefined
	const m = /^(.+)-(\d{4})-?(\d{2})-?(\d{2})-(\d{2})(\d{2})(\d{2})\.md$/.exec(name.slice(prefix.length))
	if (!m) return undefined
	return { module, tag: m[1]!, path: `${module}/${name}`, at: `${m[2]}-${m[3]}-${m[4]}T${m[5]}:${m[6]}:${m[7]}.000Z` }
}

/** Every review file, newest first. */
export function listReviewFiles(reviewsDir: string): ReviewFile[] {
	return readdirSync(reviewsDir, { withFileTypes: true })
		.filter((d) => d.isDirectory())
		.flatMap((d) => readdirSync(join(reviewsDir, d.name)).map((name) => parseFileName(d.name, name)))
		.filter((f): f is ReviewFile => !!f)
		.sort((a, b) => b.at.localeCompare(a.at))
}

export const fileNameFor = (module: string, tag: string, at: string): string => `review-${module}-${tag}-${at.slice(0, 10).replaceAll('-', '')}-${at.slice(11, 19).replaceAll(':', '')}.md`

export const versionKey = (module: string, tag: string): string => `${module}@${normalizeTag(tag)}`
export { sameTag }
