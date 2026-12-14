import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from './api.ts'
import { AutoSize, Markdown } from './ui.tsx'

interface Props {
	/** Names this text for the safety copy in the browser. */
	name: string
	label: string
	value: string
	onSave: (value: string, leaving: boolean) => Promise<unknown>
	placeholder: string
	oneLine?: boolean
	disabled?: boolean
}

const draftKey = (name: string) => `draft:${name}`
const readDraft = (name: string) => {
	try {
		return localStorage.getItem(draftKey(name))
	} catch {
		return null
	}
}
const writeDraft = (name: string, value: string | null) => {
	try {
		if (value === null) localStorage.removeItem(draftKey(name))
		else localStorage.setItem(draftKey(name), value)
	} catch {
		// Private windows may refuse; the app still saves.
	}
}

/**
 * Text that turns into a field when you click it. It saves while you type. Until the app has
 * confirmed a change, a copy stays in the browser, so nothing is lost when the app or the page closes.
 */
export function EditText({ name, label, value, onSave, placeholder, oneLine, disabled }: Props) {
	const [draft, setDraft] = useState<string | null>(() => {
		const kept = readDraft(name)
		return kept !== null && kept !== value ? kept : null
	})
	const [editing, setEditing] = useState(false)
	const [problem, setProblem] = useState<string>()
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
	const pending = useRef<string | null>(draft)
	const save = useRef(onSave)
	save.current = onSave

	const flush = useCallback(
		(leaving = false) => {
			clearTimeout(timer.current)
			const text = pending.current
			if (text === null) return
			save.current(text, leaving).then(
				() => {
					if (pending.current !== text) return // typed more meanwhile; that save is on its way
					pending.current = null
					writeDraft(name, null)
					setProblem(undefined)
					setDraft(null)
				},
				(e: Error) => {
					setProblem(e.message)
					// The app is closed: try again until it's back. Other errors need the reviewer.
					if (e instanceof ApiError && e.status === 0) timer.current = setTimeout(() => flush(), 3000)
				},
			)
		},
		[name],
	)

	useEffect(() => {
		if (pending.current !== null) flush() // left over from last time
		const onHide = () => flush(true)
		addEventListener('pagehide', onHide)
		return () => {
			removeEventListener('pagehide', onHide)
			flush()
			clearTimeout(timer.current)
		}
	}, [flush])

	const change = (text: string) => {
		const next = oneLine ? text.replace(/\n/g, ' ') : text
		setDraft(next)
		pending.current = next
		writeDraft(name, next)
		clearTimeout(timer.current)
		timer.current = setTimeout(() => flush(), 600)
	}
	const shown = draft ?? value

	if (editing && !disabled) {
		return (
			<div className={`edit ${oneLine ? 'one-line' : ''}`}>
				<AutoSize
					value={shown}
					onChange={change}
					aria-label={label}
					placeholder={placeholder}
					autoFocus
					onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
					onBlur={() => {
						flush()
						setEditing(false)
					}}
					onKeyDown={(e) => {
						if (e.key === 'Escape' || (e.key === 'Enter' && (oneLine || e.metaKey || e.ctrlKey))) {
							e.preventDefault()
							e.currentTarget.blur()
						}
					}}
				/>
				{problem && <p className="not-saved">Not saved yet: {problem}</p>}
			</div>
		)
	}
	const text = shown.trim()
	const open = () => setEditing(true)
	return (
		<div className={`edit ${oneLine ? 'one-line' : ''}`}>
			<div
				className={`editable ${text ? '' : 'empty'}`}
				role={disabled ? undefined : 'button'}
				tabIndex={disabled ? undefined : 0}
				aria-label={disabled ? undefined : `Edit ${label}`}
				onClick={(e) => {
					// Links work, and selecting text doesn't start editing.
					if (disabled || (e.target as Element).closest('a') || getSelection()?.toString()) return
					open()
				}}
				onKeyDown={(e) => {
					if (disabled || e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
					e.preventDefault()
					open()
				}}
			>
				{text ? <Markdown text={shown} inline={oneLine} /> : placeholder}
			</div>
			{problem && <p className="not-saved">Not saved yet: {problem}</p>}
		</div>
	)
}
