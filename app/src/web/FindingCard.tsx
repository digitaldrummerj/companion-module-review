import { useEffect, useRef, useState } from 'react'
import { describeTemplateLinks, templateLinks } from '../shared/templatelinks.ts'
import { SEVERITIES, aboutMissingFile, severityInfo } from '../shared/types.ts'
import type { Finding, Severity } from '../shared/types.ts'
import { api } from './api.ts'
import type { ReviewView } from './api.ts'
import { EditText } from './EditText.tsx'
import { Banner, Dialog, FindingKey, Markdown, link, useAction } from './ui.tsx'

const CLASSIFICATION = { new: 'New', regression: 'Worked before', 'pre-existing': 'Was there before' } as const

function where(f: Finding, review: ReviewView) {
	const base = review.facts?.sourceLinkBase
	return f.locations.map((l, i) => {
		const label = `${l.file}${l.line ? `:${l.line}${l.endLine && l.endLine !== l.line ? `-${l.endLine}` : ''}` : ''}`
		const lines = l.line ? `#L${l.line}${l.endLine && l.endLine !== l.line ? `-L${l.endLine}` : ''}` : ''
		return (
			<span key={i}>
				{base && !l.file.startsWith('/') && !aboutMissingFile(f) ? (
					<a href={`${base}/${l.file.split('/').map(encodeURIComponent).join('/')}${lines}`} target="_blank" rel="noopener noreferrer">
						{label}
					</a>
				) : (
					label
				)}
			</span>
		)
	})
}

function DropDialog({ finding, review, onClose, onDone }: { finding: Finding; review: ReviewView; onClose: () => void; onDone: (r: ReviewView) => void }) {
	const [remember, setRemember] = useState<'review' | 'finding' | 'rule'>('review')
	const [reason, setReason] = useState('')
	const action = useAction()
	const script = finding.source.kind === 'script'
	const open = finding.ruleId === 'open/unlisted'
	return (
		<Dialog title="Drop this finding" onClose={onClose}>
			<form
				onSubmit={(e) => {
					e.preventDefault()
					action.run(async () => {
						onDone(await api.post(`/api/reviews/${review.id}/findings/${finding.uid}/drop`, { remember, reason }))
						onClose()
					})
				}}
			>
				<fieldset className="choices">
					<legend className="sr">How long should it stay away?</legend>
					<label>
						<input type="radio" name="remember" checked={remember === 'review'} onChange={() => setRemember('review')} />
						<span>
							<b>Only in this review</b>
							<small>The next version is checked for it again.</small>
						</span>
					</label>
					{!script && (
						<label>
							<input type="radio" name="remember" checked={remember === 'finding'} onChange={() => setRemember('finding')} />
							<span>
								<b>Never again for {review.module}</b>
								<small>Claude is told not to report this one. The rule stays on.</small>
							</span>
						</label>
					)}
					{!open && (
						<label>
							<input type="radio" name="remember" checked={remember === 'rule'} onChange={() => setRemember('rule')} />
							<span>
								<b>Turn the rule off for {review.module}</b>
								<small>
									<code>{finding.ruleId}</code> no longer runs for this module.
								</small>
							</span>
						</label>
					)}
				</fieldset>
				<label className="field">
					Reason
					<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={remember === 'review' ? 'Optional' : 'Helps whoever reads this next year'} />
				</label>
				{action.error && <Banner kind="bad">{action.error}</Banner>}
				<div className="dialog-actions">
					<button type="button" onClick={onClose}>
						Keep it
					</button>
					<button type="submit" className="primary" disabled={action.busy}>
						Drop
					</button>
				</div>
			</form>
		</Dialog>
	)
}

export function FindingCard({
	finding: f,
	review,
	onChange,
	onUndo,
	onAsk,
}: {
	finding: Finding
	review: ReviewView
	onChange: (r: ReviewView) => void
	onUndo: (f: Finding) => void
	onAsk: (uid: string) => void
}) {
	const id = review.ids[f.uid]
	const info = severityInfo(f.severity)
	const templates = f.body === undefined ? templateLinks(f, review.facts) : []
	const [open, setOpen] = useState(true)
	const [dropping, setDropping] = useState(false)
	const [menu, setMenu] = useState(false)
	const menuRef = useRef<HTMLDivElement>(null)
	const action = useAction()
	const path = `/api/reviews/${review.id}/findings/${f.uid}`
	const post = (what: string, body = {}) => action.run(async () => onChange(await api.post(`${path}/${what}`, body)))
	const save = (field: string) => async (value: string, leaving: boolean) => onChange(await api.patch(path, { [field]: value }, leaving))

	useEffect(() => {
		if (!menu) return
		const close = (e: Event) => {
			if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMenu(false)
		}
		addEventListener('pointerdown', close)
		addEventListener('keydown', close)
		return () => {
			removeEventListener('pointerdown', close)
			removeEventListener('keydown', close)
		}
	}, [menu])

	const text = (field: 'whatGoesWrong' | 'whyItHappens' | 'howToFix' | 'confirmBy', label: string, placeholder: string) => (
		<section>
			<h4>{label}</h4>
			<EditText name={`${review.id}/${f.uid}/${field}`} label={label} value={f[field]} onSave={save(field)} placeholder={placeholder} />
		</section>
	)

	return (
		<article className={`finding sev-${f.severity}`} id={`f-${f.uid}`} aria-label={id ? `${id}: ${f.title}` : f.title}>
			<header>
				<button type="button" className="key-button" onClick={() => setOpen(!open)} aria-expanded={open} title={open ? 'Fold' : 'Unfold'}>
					<FindingKey severity={f.severity} id={id} />
				</button>
				<div className="finding-title">
					<EditText name={`${review.id}/${f.uid}/title`} label="title" value={f.title} onSave={save('title')} placeholder="Title" oneLine />
					<p className="finding-meta">
						{f.source.kind === 'manual' ? <span>Added by you</span> : f.source.kind === 'imported' ? null : <a href={link('rules', ...f.ruleId.split('/'))}>{f.ruleId}</a>}
						{f.source.kind === 'script' && <span>Scripted check</span>}
						{f.verification === 'verified' && <span className="good">{f.verificationReason === 'Checked by the reviewer' ? 'Checked by you' : 'Confirmed by a second check'}</span>}
						{f.classification && f.classification !== 'new' && <span>{CLASSIFICATION[f.classification]}</span>}
						{f.original && <span>Edited</span>}
					</p>
				</div>
				<div className="finding-tools">
					<label>
						<span className="sr">Severity</span>
						<select value={f.severity} onChange={(e) => action.run(async () => onChange(await api.patch(path, { severity: e.target.value as Severity })))}>
							{SEVERITIES.map((s) => (
								<option key={s.id} value={s.id}>
									{s.label}
								</option>
							))}
						</select>
					</label>
					<button type="button" onClick={() => setDropping(true)}>
						Drop
					</button>
					<button type="button" onClick={() => onAsk(f.uid)}>
						Ask
					</button>
					<div className="menu" ref={menuRef}>
						<button type="button" className="quiet" aria-haspopup="true" aria-expanded={menu} aria-label="More" onClick={() => setMenu(!menu)}>
							⋯
						</button>
						{menu && (
							<div className="menu-list" onClick={() => setMenu(false)}>
								<button type="button" onClick={() => post('move', { by: -1 })}>
									Move up
								</button>
								<button type="button" onClick={() => post('move', { by: 1 })}>
									Move down
								</button>
								{f.original && (
									<button type="button" onClick={() => post('reset')}>
										Undo all edits
									</button>
								)}
								<button type="button" onClick={() => action.run(async () => onChange(await api.patch(path, { done: !f.done })))}>
									{f.done ? 'Not fixed after all' : 'Tick off as fixed'}
								</button>
							</div>
						)}
					</div>
				</div>
			</header>
			{action.error && <Banner kind="bad">{action.error}</Banner>}
			{f.status === 'open' && info.blocking && (f.verification === 'uncertain' || f.verification === 'failed') && (
				<div className="check-me">
					<p>
						<b>Needs your check.</b> <Markdown text={f.verificationReason ?? ''} inline />
					</p>
					<button type="button" onClick={() => post('confirm')} disabled={action.busy}>
						I checked it, keep it
					</button>
				</div>
			)}
			{open &&
				(f.body !== undefined ? (
					<div className="finding-body">
						<EditText name={`${review.id}/${f.uid}/body`} label="text" value={f.body} onSave={save('body')} placeholder="Add the text" />
					</div>
				) : (
					<div className="finding-body">
						{text('whatGoesWrong', f.severity === 'note' ? 'Note' : 'What goes wrong', 'Who is affected, what do they do, what do they see?')}
						{f.severity === 'note' && f.whyItHappens && (
							<section>
								<h4>Why it happens</h4>
								{f.source.kind === 'script' ? <pre className="message">{f.whyItHappens}</pre> : <Markdown text={f.whyItHappens} />}
							</section>
						)}
						{f.severity === 'note' && templates.length > 0 && <TemplateLine text={describeTemplateLinks(templates)} />}
						{f.severity !== 'note' && (
							<>
								{text('whyItHappens', 'Why it happens', 'Add the cause')}
								{f.locations.length > 0 && <p className="where">{where(f, review)}</p>}
								{templates.length > 0 && <TemplateLine text={describeTemplateLinks(templates)} />}
								{f.evidence.map((e, i) => (
									<pre key={i} className="evidence">
										<code>{numbered(e.code, e.file ? e.line : undefined)}</code>
									</pre>
								))}
								{f.source.kind !== 'script' && (info.blocking || f.source.kind === 'ai' || f.confirmBy) && text('confirmBy', 'How to confirm', 'What should someone open and look for?')}
								{text('howToFix', 'How to fix', 'What should the maintainer change?')}
							</>
						)}
					</div>
				))}
			{dropping && (
				<DropDialog
					finding={f}
					review={review}
					onClose={() => setDropping(false)}
					onDone={(r) => {
						onChange(r)
						onUndo(f)
					}}
				/>
			)}
		</article>
	)
}

function TemplateLine({ text }: { text: string }) {
	return (
		<p className="where">
			<span>
				Template: <Markdown text={text} inline />
			</span>
		</p>
	)
}

function numbered(code: string, from: number | undefined) {
	if (!from) return code
	return code.split('\n').map((line, i) => (
		<span key={i} className="code-line" data-line={from + i}>
			{line || ' '}
			{'\n'}
		</span>
	))
}
