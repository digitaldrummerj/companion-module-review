import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Severity, Thread, ThreadState } from '../shared/types.ts'
import type { IconName } from './Icon.tsx'

// ── Places in the app ────────────────────────────────────────────────────────

export const go = (path: string): void => {
	location.hash = path
}

const readPlace = (): string[] => location.hash.replace(/^#\/?/, '').split('?')[0]!.split('/').filter(Boolean).map(decodeURIComponent)
const BEHIND = 'behind-rules'

/** The rules take the whole window. `behind` is where Back leads: the place that was open before them, also after a reload. */
export function usePlace(): { behind: string[]; rule: string | undefined } {
	const [place, setPlace] = useState(readPlace)
	const [behind, setBehind] = useState(() => (place[0] === 'rules' ? (JSON.parse(sessionStorage.getItem(BEHIND) ?? '[]') as string[]) : place))
	useEffect(() => {
		const onChange = () => {
			const next = readPlace()
			setPlace(next)
			if (next[0] !== 'rules') setBehind(next)
		}
		addEventListener('hashchange', onChange)
		return () => removeEventListener('hashchange', onChange)
	}, [])
	useEffect(() => {
		sessionStorage.setItem(BEHIND, JSON.stringify(behind))
	}, [behind])
	return { behind, rule: place[0] === 'rules' ? place.slice(1).join('/') : undefined }
}

const titles: { page?: string; rules?: string } = {}
const showTitle = () => {
	const title = titles.rules ?? titles.page
	document.title = title ? `${title} - Companion Review Desk` : 'Companion Review Desk'
}
/** The name of the browser tab. The rules lie over a page that keeps running, so theirs comes first. */
export function useTitle(title: string | undefined, layer: 'page' | 'rules' = 'page'): void {
	useEffect(() => {
		titles[layer] = title
		showTitle()
		return () => {
			titles[layer] = undefined
			showTitle()
		}
	}, [title, layer])
}

export const link = (...parts: string[]): string => `#/${parts.map(encodeURIComponent).join('/')}`

// ── Text ─────────────────────────────────────────────────────────────────────

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
	if (node.tagName !== 'A') return
	const href = node.getAttribute('href') ?? ''
	if (href.startsWith('#')) return
	node.setAttribute('target', '_blank')
	node.setAttribute('rel', 'noopener noreferrer')
})

/** Findings quote code from modules, so everything is cleaned before it's shown. */
export function Markdown({ text, inline = false }: { text: string; inline?: boolean }) {
	const html = useMemo(() => {
		const raw = inline ? marked.parseInline(text, { async: false }) : marked.parse(text, { async: false })
		return DOMPurify.sanitize(raw, { FORBID_TAGS: ['style', 'form', 'input', 'img', 'svg', 'math'], FORBID_ATTR: ['style', 'class', 'id', 'name'] })
	}, [text, inline])
	return inline ? <span dangerouslySetInnerHTML={{ __html: html }} /> : <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />
}

export function ago(iso: string | null | undefined): string {
	if (!iso) return ''
	const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60_000)
	if (minutes < 1) return 'now'
	if (minutes < 60) return `${minutes} min`
	if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h`
	return `${Math.floor(minutes / 1440)} d`
}

export const date = (iso: string): string => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

// ── States and findings ──────────────────────────────────────────────────────

const STATES: Record<ThreadState, { label: string; hint: string; icon: IconName; tone?: string }> = {
	'to-review': { label: 'To review', hint: 'Waiting in the portal, not reviewed yet', icon: 'dot' },
	resubmitted: { label: 'Submitted again', hint: 'You sent a review, and the maintainer submitted it again', icon: 'again', tone: 'blue' },
	queued: { label: 'Waiting to start', hint: 'Starts when a running review is done', icon: 'clock' },
	running: { label: 'Running', hint: 'The review is running', icon: 'spinner', tone: 'blue' },
	stopped: { label: 'Stopped', hint: 'Can be resumed', icon: 'pause' },
	failed: { label: 'Failed', hint: 'Something went wrong. Open it to see what', icon: 'failed', tone: 'red' },
	editing: { label: 'Ready for you', hint: 'The findings are ready to check and edit', icon: 'pencil', tone: 'yellow' },
	sent: { label: 'Finish in the portal', hint: 'Pushed. Still waiting in the portal', icon: 'out', tone: 'yellow' },
	'left-queue': { label: 'Left the queue', hint: 'No longer waiting in the portal, but not marked as sent', icon: 'dash' },
	taken: { label: 'Someone else reviewing', hint: 'Somebody else is the reviewer in the portal', icon: 'person' },
	settled: { label: 'Reviewed', hint: 'Sent, and no longer in the queue', icon: 'check' },
}

/** How a version is doing, in words and as an icon. */
export function statusOf(t: Thread, reviewer: string | null | undefined): { label: string; hint: string; icon: IconName; tone?: string } {
	const state = STATES[t.state]
	if (t.answering) return { label: 'Answering', hint: 'Claude is answering your question', icon: 'spinner', tone: 'blue' }
	if (t.notAssigned) return { ...state, label: 'Not assigned', hint: "You couldn't be made the reviewer, so the review didn't start" }
	if (t.state === 'taken') return { ...state, label: reviewer ? `${reviewer} reviewing` : state.label }
	if (t.state === 'to-review' && t.newModule) return { ...state, label: 'New module', hint: `${state.hint}. Never published before` }
	if (t.state !== 'settled') return state
	if (t.verdict === 'approved') return { ...state, label: 'Approved', tone: 'green' }
	if (t.verdict === 'changes') return { ...state, label: 'Changes required', icon: 'back', tone: 'orange' }
	if (t.verdict === 'withdrawn') return { ...state, label: 'Withdrawn', icon: 'dash' }
	return state
}

export const FindingKey = ({ severity, id }: { severity: Severity; id?: string }) => <span className={`key finding-key sev-${severity}`}>{id ?? (severity === 'note' ? 'Note' : '–')}</span>

// ── Controls ─────────────────────────────────────────────────────────────────

export function Banner({ kind, children }: { kind: 'info' | 'warn' | 'bad'; children: ReactNode }) {
	return (
		<div className={`banner ${kind}`} role={kind === 'bad' ? 'alert' : 'status'}>
			{children}
		</div>
	)
}

/** Runs something, shows that it's busy, and shows what went wrong. */
export function useAction(): { busy: boolean; error: string | undefined; run: (work: () => Promise<unknown>) => void; clear: () => void } {
	const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false })
	const run = useCallback((work: () => Promise<unknown>) => {
		setState({ busy: true })
		work().then(
			() => setState({ busy: false }),
			(e: Error) => setState({ busy: false, error: e.message }),
		)
	}, [])
	return { busy: state.busy, error: state.error, run, clear: useCallback(() => setState({ busy: false }), []) }
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
	const ref = useRef<HTMLDialogElement>(null)
	const id = useId()
	useEffect(() => {
		const d = ref.current
		d?.showModal()
		return () => d?.close()
	}, [])
	// Going somewhere else with the browser's buttons closes it, or it would block the new page.
	const close = useRef(onClose)
	close.current = onClose
	useEffect(() => {
		const onLeave = () => close.current()
		addEventListener('hashchange', onLeave)
		return () => removeEventListener('hashchange', onLeave)
	}, [])
	return (
		<dialog
			ref={ref}
			aria-labelledby={id}
			onCancel={(e) => {
				e.preventDefault()
				onClose()
			}}
		>
			<header className="dialog-head">
				<h2 id={id}>{title}</h2>
				<button type="button" className="quiet" onClick={onClose}>
					Close
				</button>
			</header>
			{children}
		</dialog>
	)
}

/** Browsers offer the clipboard only over https or on the same computer. Opened from another device, the old way still works. */
async function copy(text: string, near: Element): Promise<void> {
	if (navigator.clipboard) return navigator.clipboard.writeText(text)
	const field = document.createElement('textarea')
	field.value = text
	field.className = 'sr'
	near.after(field) // inside the dialog, because the rest of the page can't be selected while one is open
	field.select()
	const done = document.execCommand('copy')
	field.remove()
	if (!done) throw new Error('The browser refused to copy')
}

export function Copy({ text, label }: { text: string; label: string }) {
	const [result, setResult] = useState<string>()
	const show = (what: string) => {
		setResult(what)
		setTimeout(() => setResult(undefined), 2000)
	}
	return (
		<button
			type="button"
			onClick={(e) =>
				void copy(text, e.currentTarget).then(
					() => show('Copied'),
					() => show('Select it and copy by hand'),
				)
			}
		>
			{result ?? label}
		</button>
	)
}

export function AutoSize({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void } & Omit<React.ComponentProps<'textarea'>, 'value' | 'onChange'>) {
	const ref = useRef<HTMLTextAreaElement>(null)
	useLayoutEffect(() => {
		const t = ref.current
		if (!t) return
		t.style.height = 'auto'
		t.style.height = `${t.scrollHeight + 2}px`
	}, [value])
	return <textarea ref={ref} value={value} onChange={(e) => onChange(e.target.value)} rows={1} {...rest} />
}
