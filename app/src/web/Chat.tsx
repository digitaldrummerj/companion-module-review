import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChatMessage } from '../shared/types.ts'
import { api, useLive } from './api.ts'
import type { ReviewView } from './api.ts'
import { Icon } from './Icon.tsx'
import { AutoSize, Banner, Markdown, useAction } from './ui.tsx'

/** What you typed stays until it's sent, also when the page is closed. */
function useDraft(name: string): [string, (text: string) => void] {
	const [text, setText] = useState(() => localStorage.getItem(name) ?? '')
	const change = (next: string) => {
		setText(next)
		if (next) localStorage.setItem(name, next)
		else localStorage.removeItem(name)
	}
	return [text, change]
}

function Looked({ steps }: { steps: string[] }) {
	const [open, setOpen] = useState(false)
	if (steps.length === 0) return null
	return (
		<div>
			<button type="button" className="more" aria-expanded={open} onClick={() => setOpen(!open)}>
				{open ? 'Hide the steps' : `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}`}
			</button>
			{open && (
				<ol className="chat-steps">
					{steps.map((s, i) => (
						<li key={i}>{s}</li>
					))}
				</ol>
			)}
		</div>
	)
}

function Message({ message: m, onRemove, onAgain }: { message: ChatMessage; onRemove: () => void; onAgain: () => void }) {
	if (m.from === 'you')
		return (
			<li className="chat-you">
				{m.about && <p className="chat-about">{m.about}</p>}
				<Markdown text={m.text} />
				{m.status === 'waiting' && (
					<p className="chat-about">
						Sent after this answer.{' '}
						<button type="button" className="more" onClick={onRemove}>
							Take it back
						</button>
					</p>
				)}
			</li>
		)
	return (
		<li className="chat-claude">
			{m.status !== 'running' && <Looked steps={m.steps ?? []} />}
			{m.text && <Markdown text={m.text} />}
			{m.changes && m.changes.length > 0 && (
				<ul className="chat-changes">
					{m.changes.map((c, i) => (
						<li key={i}>
							<Icon name="pencil" />
							<span>{c}</span>
						</li>
					))}
				</ul>
			)}
			{m.status === 'running' && (
				<p className="chat-busy" role="status">
					<Icon name="spinner" tone="blue" /> {m.steps?.at(-1) ?? 'Thinking'}
				</p>
			)}
			{m.status === 'stopped' && <p className="chat-about">Stopped.</p>}
			{m.status === 'failed' && (
				<Banner kind="bad">
					{m.error}
					<span className="banner-actions">
						<button type="button" onClick={onAgain}>
							Try again
						</button>
					</span>
				</Banner>
			)}
		</li>
	)
}

/** The conversation about a review, at the bottom of its page. */
export function Chat({ review, about, onAbout }: { review: ReviewView; about: string | undefined; onAbout: (uid: string | undefined) => void }) {
	const path = `/api/reviews/${encodeURIComponent(review.id)}/chat`
	const { data, set } = useLive<ChatMessage[]>(path, (e) => e.type === 'chat' && e.id === review.id)
	const messages = data ?? []
	const busy = messages.some((m) => m.status === 'running')
	const [open, setOpen] = useState(false)
	const [tall, setTall] = useState(false)
	const [text, setText] = useDraft(`draft:chat/${review.id}`)
	const action = useAction()
	const log = useRef<HTMLOListElement>(null)
	const box = useRef<HTMLDivElement>(null)
	/** Follows the answer, until you scroll up to read something. */
	const follow = useRef(true)
	const finding = review.findings.find((f) => f.uid === about)

	useEffect(() => {
		if (about) box.current?.querySelector('textarea')?.focus()
	}, [about])
	useLayoutEffect(() => {
		if (open && follow.current && log.current) log.current.scrollTop = log.current.scrollHeight
	}, [messages, open, tall])

	const send = (what: string, uid?: string) =>
		action.run(async () => {
			set(await api.post<ChatMessage[]>(path, { text: what, about: uid }))
			follow.current = true
			setOpen(true)
		})
	const submit = () => {
		if (!text.trim() || action.busy) return
		send(text, finding?.uid)
		setText('')
		onAbout(undefined)
	}

	return (
		<section className={`chat ${open ? 'open' : ''} ${tall ? 'tall' : ''}`} aria-label="Conversation" ref={box}>
			{messages.length > 0 && (
				<div className="chat-head">
					<button type="button" className="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
						<Icon name="chevron" /> Conversation
						{!open && busy && <Icon name="spinner" tone="blue" />}
					</button>
					{open && (
						<button type="button" className="quiet" onClick={() => setTall(!tall)}>
							{tall ? 'Smaller' : 'Larger'}
						</button>
					)}
				</div>
			)}
			{open && messages.length > 0 && (
				<ol
					className="chat-log"
					ref={log}
					onScroll={(e) => {
						const t = e.currentTarget
						follow.current = t.scrollHeight - t.scrollTop - t.clientHeight < 40
					}}
				>
					{messages.map((m, i) => (
						<Message
							key={m.id}
							message={m}
							onRemove={() => action.run(async () => set(await api.post<ChatMessage[]>(`${path}/${m.id}/remove`)))}
							onAgain={() => send(messages.slice(0, i).findLast((x) => x.from === 'you')?.text ?? '')}
						/>
					))}
				</ol>
			)}
			{action.error && <Banner kind="bad">{action.error}</Banner>}
			<form
				className="chat-box"
				onSubmit={(e) => {
					e.preventDefault()
					submit()
				}}
			>
				{finding && (
					<p className="chat-about">
						About {review.ids[finding.uid] ?? 'the note'}: {finding.title}{' '}
						<button type="button" className="more" onClick={() => onAbout(undefined)}>
							Remove
						</button>
					</p>
				)}
				<AutoSize
					value={text}
					onChange={setText}
					aria-label="Message to Claude"
					placeholder="Ask about this review, or say what to change"
					onKeyDown={(e) => {
						if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
						e.preventDefault()
						submit()
					}}
				/>
				{busy && (
					<button type="button" onClick={() => action.run(() => api.post(`${path}/stop`))}>
						Stop
					</button>
				)}
				<button type="submit" className="primary" disabled={!text.trim() || action.busy}>
					Send
				</button>
			</form>
		</section>
	)
}
