// What the reviewer does to a review on the page.
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { parseDocument } from 'yaml'
import type { Document, YAMLMap } from 'yaml'
import { isSeverity } from '../shared/types.ts'
import type { Dismissal, Finding, FindingText, Review, RuleSetting, Severity } from '../shared/types.ts'
import { drop } from './ai.ts'
import { settingsPath } from './rules.ts'
import { writeFileSafely } from './store.ts'

const TEXT_FIELDS = ['title', 'whatGoesWrong', 'whyItHappens', 'howToFix', 'confirmBy', 'body'] as const

export interface FindingPatch extends Partial<FindingText> {
	severity?: Severity
	done?: boolean
}

const need = (r: Review, uid: string): Finding => {
	const f = r.findings.find((x) => x.uid === uid)
	if (!f) throw new Error('This finding is gone. Reload the page.')
	return f
}

const textOf = (f: Finding): FindingText & { severity: Severity } => ({
	title: f.title,
	whatGoesWrong: f.whatGoesWrong,
	whyItHappens: f.whyItHappens,
	howToFix: f.howToFix,
	confirmBy: f.confirmBy,
	severity: f.severity,
	...(f.body !== undefined ? { body: f.body } : {}),
})

const sameText = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b)

export function patchFinding(r: Review, uid: string, patch: FindingPatch): void {
	const f = need(r, uid)
	const before = textOf(f)
	for (const key of TEXT_FIELDS) {
		const value = patch[key]
		if (value === undefined) continue
		if (typeof value !== 'string') throw new Error(`${key} must be text`)
		if (key === 'title') {
			const title = value.replace(/\s+/g, ' ').trim()
			if (!title) throw new Error('A finding needs a title')
			f.title = title
		} else if (key !== 'body' || f.body !== undefined) f[key] = value.replace(/\r\n/g, '\n').trim()
	}
	if (patch.severity !== undefined) {
		if (!isSeverity(patch.severity)) throw new Error('Unknown severity')
		if (patch.severity !== f.severity) {
			f.severity = patch.severity
			// Goes to the end of its new section.
			r.findings = [...r.findings.filter((x) => x !== f), f]
		}
	}
	if (patch.done !== undefined) f.done = patch.done
	if (sameText(before, textOf(f))) return
	if (f.source.kind !== 'manual') f.original ??= before
	if (f.original && sameText(f.original, textOf(f))) delete f.original
}

/** Back to what the check wrote. */
export function resetFinding(r: Review, uid: string): void {
	const f = need(r, uid)
	if (!f.original) return
	Object.assign(f, f.original)
	delete f.original
}

export function dropFinding(r: Review, uid: string, reason: string): void {
	drop(need(r, uid), 'reviewer', reason.trim() || 'Dropped by the reviewer')
}

export function restoreFinding(r: Review, uid: string): void {
	const f = need(r, uid)
	f.status = 'open'
	delete f.droppedBy
	delete f.dropReason
	delete f.mergedInto
	if (f.verification === 'refuted') f.verification = 'uncertain'
}

/** The reviewer looked at the code and agrees. */
export function confirmFinding(r: Review, uid: string): void {
	const f = need(r, uid)
	f.verification = 'verified'
	f.verificationReason = 'Checked by the reviewer'
}

/** One place up or down among the findings of the same severity. */
export function moveFinding(r: Review, uid: string, by: -1 | 1): void {
	const f = need(r, uid)
	const peers = r.findings.filter((x) => x.status === 'open' && x.severity === f.severity)
	const other = peers[peers.indexOf(f) + by]
	if (!other) return
	const i = r.findings.indexOf(f)
	const j = r.findings.indexOf(other)
	r.findings[i] = other
	r.findings[j] = f
}

export function addFinding(r: Review, severity: Severity): string {
	if (!isSeverity(severity)) throw new Error('Unknown severity')
	const uid = randomUUID()
	r.findings.push({
		uid,
		ruleId: 'open/unlisted',
		severity,
		title: severity === 'note' ? 'New note' : 'New finding',
		whatGoesWrong: '',
		whyItHappens: '',
		howToFix: '',
		confirmBy: '',
		locations: [],
		evidence: [],
		source: { kind: 'manual' },
		verification: 'not-needed',
		status: 'open',
	})
	return uid
}

export function editAssumption(r: Review, uid: string, patch: { text?: string; basedOn?: string; remove?: boolean }): void {
	if (patch.remove) {
		r.assumptions = r.assumptions.filter((a) => a.uid !== uid)
		return
	}
	const a = r.assumptions.find((x) => x.uid === uid)
	if (!a) throw new Error('This assumption is gone. Reload the page.')
	if (patch.text !== undefined) a.text = patch.text.trim()
	if (patch.basedOn !== undefined) a.basedOn = patch.basedOn.trim()
}

// ── Rule settings ────────────────────────────────────────────────────────────

function changeSettings(rulesDir: string, module: string | null, change: (doc: Document) => void): void {
	const file = settingsPath(rulesDir, module)
	const doc = parseDocument(existsSync(file) ? readFileSync(file, 'utf8') : '')
	if (doc.errors.length > 0) throw new Error(`${file} has a mistake: ${doc.errors[0]!.message}`)
	doc.contents ??= doc.createNode({}) as unknown as typeof doc.contents
	change(doc)
	for (const key of ['rules', 'dismissed']) {
		const node = doc.get(key) as YAMLMap | undefined
		if (node && typeof node === 'object') node.flow = false
	}
	writeFileSafely(file, doc.toString({ lineWidth: 0 }))
}

/** Changes a rule for every module (module = null) or for one. An empty setting goes back to the default. */
export function setRule(rulesDir: string, module: string | null, ruleId: string, setting: RuleSetting): void {
	changeSettings(rulesDir, module, (doc) => {
		const clean = Object.fromEntries(Object.entries(setting).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0)))
		if (Object.keys(clean).length === 0) {
			doc.deleteIn(['rules', ruleId])
			const rules = doc.get('rules') as YAMLMap | undefined
			if (rules?.items?.length === 0) doc.set('rules', doc.createNode({}))
		} else {
			if (!doc.get('rules')) doc.set('rules', doc.createNode({}))
			doc.setIn(['rules', ruleId], doc.createNode(clean))
		}
	})
}

export function addDismissal(rulesDir: string, module: string, dismissal: Dismissal): void {
	changeSettings(rulesDir, module, (doc) => {
		if (!doc.get('dismissed')) doc.set('dismissed', doc.createNode([]))
		doc.addIn(['dismissed'], doc.createNode(dismissal))
	})
}
