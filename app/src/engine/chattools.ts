// What Claude can change in a review during a conversation: the same things as you on the page, and
// nothing else. Claude calls these over MCP, so this file also speaks the little of it that's needed.
import { SEVERITIES, severityInfo } from '../shared/types.ts'
import type { CodeLocation, Evidence, Review, Severity } from '../shared/types.ts'
import { addFinding, confirmFinding, editAssumption, patchFinding, restoreFinding } from './edits.ts'
import type { FindingPatch } from './edits.ts'
import { findingIds } from './markdown.ts'

/** Names for everything Claude can point at: H1 as in the review, NOTE1 for notes, D1 for dropped findings, A1 for assumptions. */
export function labels(review: Review): { findings: Map<string, string>; assumptions: Map<string, string> } {
	const ids = findingIds(review.findings)
	const findings = new Map([...ids].map(([uid, id]) => [id, uid]))
	review.findings.filter((f) => f.status === 'open' && f.severity === 'note').forEach((f, i) => findings.set(`NOTE${i + 1}`, f.uid))
	review.findings.filter((f) => f.status === 'dropped').forEach((f, i) => findings.set(`D${i + 1}`, f.uid))
	const shown = review.assumptions.filter((a) => a.findings.some((uid) => ids.has(uid)))
	return { findings, assumptions: new Map(shown.map((a, i) => [`A${i + 1}`, a.uid])) }
}

/** The findings by name, so Claude keeps up when they are renumbered. */
export function listFindings(review: Review): string {
	const { findings } = labels(review)
	const line = ([id, uid]: [string, string]) => {
		const f = review.findings.find((x) => x.uid === uid)!
		return `${id}: ${f.title}${f.status === 'dropped' ? ` (dropped: ${f.dropReason ?? 'no reason'})` : ''}`
	}
	return [...findings].map(line).join('\n') || 'No findings.'
}

const text = (description: string) => ({ type: 'string', description })
const id = text('The name of the finding now, for example H1, NOTE1 or D1')
const severity = { type: 'string', enum: SEVERITIES.map((s) => s.id) }
const parts = {
	title: text('The effect users see, in plain words'),
	whatGoesWrong: text('Who is affected, what they do and what they see. For a note: its text'),
	whyItHappens: text('The cause, in a few short sentences'),
	howToFix: text('One plain sentence, then code if it helps'),
	confirmBy: text('What to open and what to look for. The review file only has it for critical and high findings'),
}

const TOOLS = [
	{
		name: 'edit_finding',
		description: 'Changes the text or the severity of a finding. Give only what changes. A finding from an older review file has one `body` instead of separate parts.',
		inputSchema: { type: 'object', required: ['id'], properties: { id, severity, ...parts, body: text('The whole text, for a finding from an older review file') } },
	},
	{
		name: 'drop_finding',
		description: 'Takes a finding out of the review. It can be put back.',
		inputSchema: {
			type: 'object',
			required: ['id', 'reason'],
			properties: {
				id,
				reason: text('Why, in one sentence. Can become public, so nothing about who said what'),
				remember: {
					type: 'string',
					enum: ['review', 'finding', 'rule'],
					description:
						'"review": only here, the usual choice. "finding": never report it again for this module. "rule": turn its rule off for this module. The last two only when the reviewer asks for it.',
				},
			},
		},
	},
	{ name: 'restore_finding', description: 'Puts a dropped finding back (D1, D2, …).', inputSchema: { type: 'object', required: ['id'], properties: { id } } },
	{
		name: 'add_finding',
		description: 'Adds a finding. The app copies the code from the locations into the review.',
		inputSchema: {
			type: 'object',
			required: ['severity', 'title', 'whatGoesWrong'],
			properties: {
				severity,
				...parts,
				locations: {
					type: 'array',
					items: { type: 'object', required: ['file', 'line'], properties: { file: text('Path from the module folder'), line: { type: 'integer' }, endLine: { type: 'integer' } } },
				},
			},
		},
	},
	{ name: 'mark_checked', description: 'Marks a blocking finding as checked by the reviewer, when they say it is right.', inputSchema: { type: 'object', required: ['id'], properties: { id } } },
	{
		name: 'edit_assumption',
		description: 'Rewrites or removes an assumption (A1, A2, …).',
		inputSchema: { type: 'object', required: ['id'], properties: { id: text('For example A1'), text: text('The new text'), remove: { type: 'boolean' } } },
	},
]

export interface ToolContext {
	review: () => Review
	change: (edit: (review: Review) => void) => void
	/** Drops a finding, and remembers it for later versions if asked to. */
	drop: (uid: string, reason: string, remember: string) => void
	quote: (where: CodeLocation) => Promise<Evidence | undefined>
	/** One line for the reviewer about what changed. */
	changed: (line: string) => void
}

type Args = Record<string, unknown>
const FIELD_NAMES: Record<string, string> = { title: 'title', whatGoesWrong: 'what goes wrong', whyItHappens: 'why it happens', howToFix: 'how to fix', confirmBy: 'how to confirm', body: 'text' }

export async function callTool(name: string, args: Args, ctx: ToolContext): Promise<string> {
	const names = labels(ctx.review())
	const wanted = String(args.id ?? '').toUpperCase()
	const uidOf = (): string => {
		const uid = names.findings.get(wanted)
		if (!uid) throw new Error(`There is no finding ${wanted}. These are the findings now:\n${listFindings(ctx.review())}`)
		return uid
	}
	const titleOf = (uid: string) => ctx.review().findings.find((f) => f.uid === uid)!.title
	const patch = Object.fromEntries(Object.entries(args).filter(([k, v]) => k in FIELD_NAMES && typeof v === 'string')) as FindingPatch

	if (name === 'edit_finding') {
		const uid = uidOf()
		const title = titleOf(uid)
		const isWhole = ctx.review().findings.find((f) => f.uid === uid)!.body !== undefined
		const wrong = Object.keys(patch).filter((k) => k !== 'title' && (k === 'body') !== isWhole)
		if (wrong.length > 0) throw new Error(isWhole ? 'This finding has one text. Use `body`, and give all of it.' : 'This finding has separate parts, no `body`.')
		ctx.change((r) => patchFinding(r, uid, { ...patch, ...(args.severity ? { severity: args.severity as Severity } : {}) }))
		const fields = Object.keys(patch).map((k) => FIELD_NAMES[k])
		ctx.changed(`Changed ${wanted}, ${title}: ${[args.severity && `severity to ${severityInfo(args.severity as Severity).label.toLowerCase()}`, ...fields].filter(Boolean).join(', ')}`)
	} else if (name === 'drop_finding') {
		const uid = uidOf()
		const title = titleOf(uid)
		const remember = String(args.remember ?? 'review')
		ctx.drop(uid, String(args.reason ?? ''), remember)
		ctx.changed(`Dropped ${wanted}, ${title}${remember === 'finding' ? ', and never again for this module' : remember === 'rule' ? ', and turned its rule off for this module' : ''}`)
	} else if (name === 'restore_finding') {
		const uid = uidOf()
		ctx.change((r) => restoreFinding(r, uid))
		ctx.changed(`Put back ${titleOf(uid)}`)
	} else if (name === 'add_finding') {
		const locations = (Array.isArray(args.locations) ? (args.locations as CodeLocation[]) : [])
			.slice(0, 10)
			.map((l) => ({ file: String(l.file).replace(/^\.\//, ''), line: l.line, endLine: l.endLine ?? l.line }))
		const evidence = (await Promise.all(locations.slice(0, 4).map(ctx.quote))).filter((e) => e !== undefined)
		if (locations.length > 0 && evidence.length === 0) throw new Error('None of the locations exists in this version. Check the file and the line numbers, and try again.')
		ctx.change((r) => {
			const uid = addFinding(r, args.severity as Severity)
			patchFinding(r, uid, patch)
			Object.assign(
				r.findings.find((f) => f.uid === uid)!,
				{ locations, evidence },
			)
		})
		ctx.changed(`Added ${String(args.title)}`)
	} else if (name === 'mark_checked') {
		const uid = uidOf()
		ctx.change((r) => confirmFinding(r, uid))
		ctx.changed(`Marked ${wanted}, ${titleOf(uid)}, as checked by you`)
	} else if (name === 'edit_assumption') {
		const uid = names.assumptions.get(wanted)
		if (!uid) throw new Error(`There is no assumption ${wanted}.`)
		ctx.change((r) => editAssumption(r, uid, args.remove === true ? { remove: true } : { text: String(args.text ?? '') }))
		ctx.changed(`${args.remove === true ? 'Removed' : 'Changed'} assumption ${wanted}`)
	} else throw new Error(`There is no tool ${name}`)
	return `Done. The findings now:\n${listFindings(ctx.review())}`
}

/** Answers one MCP message. undefined: it needs no answer. */
export async function answerMcp(message: { id?: unknown; method?: string; params?: { name?: string; arguments?: Args; protocolVersion?: string } }, ctx: ToolContext): Promise<object | undefined> {
	if (message.id === undefined) return undefined
	const reply = (result: object) => ({ jsonrpc: '2.0', id: message.id, result })
	switch (message.method) {
		case 'initialize':
			return reply({ protocolVersion: message.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'review', version: '1' } })
		case 'ping':
			return reply({})
		case 'tools/list':
			return reply({ tools: TOOLS })
		case 'tools/call':
			try {
				return reply({ content: [{ type: 'text', text: await callTool(message.params?.name ?? '', message.params?.arguments ?? {}, ctx) }] })
			} catch (e) {
				return reply({ isError: true, content: [{ type: 'text', text: (e as Error).message }] })
			}
		default:
			return { jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'Not supported' } }
	}
}
