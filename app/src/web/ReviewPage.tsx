import { useEffect, useState } from 'react'
import { SEVERITIES } from '../shared/types.ts'
import type { Finding, ModuleGroup, Severity, Workspace } from '../shared/types.ts'
import { api, useLive } from './api.ts'
import type { ReviewView } from './api.ts'
import { Chat } from './Chat.tsx'
import { FindingCard } from './FindingCard.tsx'
import { ResumeAll, pausedIn } from './ResumeAll.tsx'
import { Reviewer } from './Reviewer.tsx'
import { RunPanel } from './RunPanel.tsx'
import { SubmitDialog } from './SubmitDialog.tsx'
import { Banner, Dialog, FindingKey, Markdown, date, go, link, useAction, useTitle } from './ui.tsx'

const LOOKED_AT = { tag: 'What this release changed', module: 'The whole module', both: 'The whole module, new and old problems apart' } as const

function Facts({ review, group, user }: { review: ReviewView; group: ModuleGroup | undefined; user: string | null | undefined }) {
	const f = review.facts
	return (
		<dl className="facts">
			<div>
				<dt>Release</dt>
				<dd>{review.imported ? 'From a review file' : review.newModule ? 'New module' : review.previousTag ? `Update of ${review.previousTag}` : 'Not known yet'}</dd>
			</div>
			{f && (
				<div>
					<dt>API</dt>
					<dd>
						{f.apiLevel}, {f.language === 'TS' ? 'TypeScript' : 'JavaScript'}
					</dd>
				</div>
			)}
			{!review.imported && (
				<div>
					<dt>Looked at</dt>
					<dd>{LOOKED_AT[review.scope]}</dd>
				</div>
			)}
			<div>
				<dt>{review.runStatus === 'finished' || review.runStatus === 'imported' ? 'Reviewed' : 'Started'}</dt>
				<dd>{date(review.createdAt)}</dd>
			</div>
			{group && (group.reviewer || review.runStatus === 'finished' || review.runStatus === 'imported') && !review.delivery?.deliveredAt && !review.delivery?.settledByHand && (
				<div>
					<dt>Reviewer</dt>
					<dd>
						<Reviewer group={group} user={user} />
					</dd>
				</div>
			)}
			{f?.repoWebUrl && (
				<div>
					<dt>Code</dt>
					<dd>
						<a href={`${f.repoWebUrl}/tree/${f.reviewCommit ?? review.tag}`} target="_blank" rel="noopener noreferrer">
							GitHub
						</a>
					</dd>
				</div>
			)}
		</dl>
	)
}

function Summary({ review }: { review: ReviewView }) {
	const open = review.findings.filter((f) => f.status === 'open')
	const ordered = SEVERITIES.flatMap((s) => open.filter((f) => f.severity === s.id && review.ids[f.uid]))
	if (ordered.length === 0) return null
	const show = (uid: string) => {
		const card = document.getElementById(`f-${uid}`)
		card?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
		card?.querySelector<HTMLElement>('.key-button')?.focus({ preventScroll: true })
	}
	return (
		<nav className="deck" aria-label="Findings">
			{ordered.map((f) => (
				<button type="button" key={f.uid} onClick={() => show(f.uid)} title={f.title} className={f.verification === 'uncertain' ? 'unsure' : undefined}>
					<FindingKey severity={f.severity} id={review.ids[f.uid]} />
				</button>
			))}
		</nav>
	)
}

function Discard({ review, onClose }: { review: ReviewView; onClose: () => void }) {
	const action = useAction()
	return (
		<Dialog title="Discard this review" onClose={onClose}>
			<p>
				The review of {review.module} {review.tag} and its file are removed, and the version counts as not reviewed. A copy stays in <code>.review-data/trash</code>.
			</p>
			{action.error && <Banner kind="bad">{action.error}</Banner>}
			<div className="dialog-actions">
				<button type="button" onClick={onClose}>
					Keep it
				</button>
				<button
					type="button"
					className="danger"
					disabled={action.busy}
					onClick={() =>
						action.run(async () => {
							await api.post(`/api/reviews/${review.id}/discard`)
						})
					}
				>
					Discard
				</button>
			</div>
		</Dialog>
	)
}

export function ReviewPage({ id, groups, workspace }: { id: string; groups: ModuleGroup[] | undefined; workspace: Workspace | undefined }) {
	const { data: review, error, gone, set } = useLive<ReviewView>(`/api/reviews/${encodeURIComponent(id)}`, (e) => (e.type === 'review' || e.type === 'removed') && e.id === id)
	const [about, setAbout] = useState<string>()
	// Discarded, or not started because somebody else reviews the module. The version's page says which.
	const { module, tag: version } = review ?? {}
	useEffect(() => {
		if (gone && module && version) go(link('version', module, version).slice(1))
	}, [gone, module, version])
	const [tab, setTab] = useState<'findings' | 'preview'>('findings')
	const [dialog, setDialog] = useState<'submit' | 'discard'>()
	const [undo, setUndo] = useState<Finding>()
	const action = useAction()

	useEffect(() => {
		if (!undo) return
		const t = setTimeout(() => setUndo(undefined), 12_000)
		return () => clearTimeout(t)
	}, [undo])
	useTitle(review && `${review.module} ${review.tag}`)

	if (!review)
		return error ? (
			<main className="page">
				<Banner kind="bad">{error}</Banner>
			</main>
		) : (
			<main className="page" aria-busy="true" />
		)

	const busy = review.runStatus === 'running' || review.runStatus === 'queued'
	const ready = review.runStatus === 'finished' || review.runStatus === 'imported'
	const open = review.findings.filter((f) => f.status === 'open')
	const d = review.delivery
	const settled = !!d?.deliveredAt || !!d?.settledByHand
	const notAssigned = review.runStatus === 'failed' && review.steps.some((s) => s.id === 'assign' && s.status === 'failed')
	const thread = groups?.flatMap((g) => g.threads).find((t) => t.reviewId === id)
	const post = (what: string, body = {}) => action.run(async () => void (await api.post(`/api/reviews/${review.id}/${what}`, body)))

	return (
		<main className="page review-page">
			<header className="page-head">
				<div className="page-title">
					<h1>
						{review.module} <span>{review.tag}</span>
					</h1>
					<div className="page-actions">
						{busy && (
							<button type="button" onClick={() => post('stop')}>
								Stop
							</button>
						)}
						{(review.runStatus === 'stopped' || review.runStatus === 'failed') && (
							<button type="button" className="primary" onClick={() => post('resume')}>
								{notAssigned ? 'Try again' : 'Resume'}
							</button>
						)}
						{!busy && !d?.commit && (
							<button type="button" className="quiet" onClick={() => setDialog('discard')}>
								Discard
							</button>
						)}
						{ready && !settled && (
							<button type="button" className="primary" onClick={() => setDialog('submit')}>
								{d?.pushedAt ? 'Finish in the portal' : 'Submit…'}
							</button>
						)}
					</div>
				</div>
				<Facts review={review} group={groups?.find((g) => g.module === review.module)} user={workspace?.user} />
			</header>

			<div className="review-columns">
				<div className="review-main">
					{action.error && <Banner kind="bad">{action.error}</Banner>}
					{notAssigned && (
						<Banner kind="bad">
							<b>This review didn't start.</b> {review.runError}
							<span className="banner-actions">
								<button type="button" onClick={() => post('resume', { assigned: true })}>
									I assigned myself, start the review
								</button>
							</span>
						</Banner>
					)}
					{review.runStatus === 'failed' && !notAssigned && (
						<Banner kind="bad">
							<b>The review stopped.</b> Finished steps are kept.
							<br />
							{review.runError?.split('\n').map((l) => (
								<span key={l} className="line">
									{l}
								</span>
							))}
							{thread?.oldTemplate && (
								<span className="banner-actions">
									<ResumeAll paused={pausedIn(groups)} />
								</span>
							)}
						</Banner>
					)}
					{review.runStatus === 'stopped' && <Banner kind="info">{review.runError ?? 'You stopped this review.'} Finished steps are kept; Resume goes on from there.</Banner>}
					{review.runStatus === 'queued' && review.steps.every((s) => s.id !== 'assign' || s.status === 'done') && <Banner kind="info">This review starts when a running one is done.</Banner>}
					{review.changedOutside && (
						<Banner kind="warn">
							<b>The review file was changed outside this page.</b> Which version counts?
							<span className="banner-actions">
								<button type="button" onClick={() => post('file', { use: 'file' })}>
									The file
								</button>
								<button type="button" onClick={() => post('file', { use: 'page' })}>
									This page
								</button>
							</span>
						</Banner>
					)}
					{settled && (
						<Banner kind={d?.build?.outcome === 'failed' ? 'bad' : 'info'}>
							{d?.portalStatus === 'APPROVED' ? 'Approved in the portal.' : d?.settledByHand ? 'Marked as sent.' : 'Sent to the maintainer.'}{' '}
							{d?.build?.outcome === 'published' && 'The build is published.'}
							{d?.build?.outcome === 'waiting' && 'The build is running.'}
							{d?.build?.outcome === 'failed' && 'The build failed. Have a look at its log.'}{' '}
							{d?.build?.logUrl && (
								<a href={d.build.logUrl} target="_blank" rel="noopener noreferrer">
									Build log
								</a>
							)}
						</Banner>
					)}
					{d?.portalAction?.state === 'running' && !d.deliveredAt && (
						<Banner kind="info">
							Claude is {review.approved ? 'approving it' : 'requesting changes'} in the portal, in your browser{d.portalAction.activity ? `: ${d.portalAction.activity}` : '…'}
						</Banner>
					)}
					{d?.portalAction?.state === 'failed' && !d.deliveredAt && (
						<Banner kind="bad">
							<b>Claude couldn't finish in the portal.</b> {d.portalAction.problem}
							<span className="banner-actions">
								<button type="button" onClick={() => setDialog('submit')}>
									Try again or do it yourself
								</button>
							</span>
						</Banner>
					)}
					{review.warnings.length > 0 && (
						<Banner kind="warn">
							{review.warnings.map((w) => (
								<span key={w} className="line">
									{w}
								</span>
							))}
						</Banner>
					)}

					{(open.length > 0 || ready) && (
						<>
							<div className="verdict-row">
								{ready && <p className={`verdict ${review.approved ? 'good' : 'bad'}`}>{review.approved ? 'Approved' : 'Changes required'}</p>}
								<Summary review={review} />
								{ready && (
									<div className="tabs" role="group" aria-label="View">
										<button type="button" aria-pressed={tab === 'findings'} onClick={() => setTab('findings')}>
											Findings
										</button>
										<button type="button" aria-pressed={tab === 'preview'} onClick={() => setTab('preview')}>
											Preview
										</button>
									</div>
								)}
							</div>
							{tab === 'findings' ? <Findings review={review} set={set} onUndo={setUndo} onAsk={setAbout} /> : <Preview review={review} />}
						</>
					)}
					{busy && open.length === 0 && <p className="side-empty">Findings show up here as the steps finish.</p>}
				</div>
				<RunPanel review={review} onChange={set} />
			</div>

			{undo && (
				<div className="toast" role="status">
					Finding dropped.
					<button
						type="button"
						onClick={() =>
							action.run(async () => {
								set(await api.post(`/api/reviews/${review.id}/findings/${undo.uid}/restore`))
								setUndo(undefined)
							})
						}
					>
						Put it back
					</button>
				</div>
			)}
			{ready && <Chat review={review} about={about} onAbout={setAbout} />}
			{dialog === 'submit' && <SubmitDialog review={review} onClose={() => setDialog(undefined)} onChange={set} />}
			{dialog === 'discard' && <Discard review={review} onClose={() => setDialog(undefined)} />}
		</main>
	)
}

function Findings({ review, set, onUndo, onAsk }: { review: ReviewView; set: (r: ReviewView) => void; onUndo: (f: Finding) => void; onAsk: (uid: string) => void }) {
	const add = useAction()
	const open = review.findings.filter((f) => f.status === 'open')
	const addFinding = (severity: Severity) =>
		add.run(async () => {
			const { review: next, uid } = await api.post<{ review: ReviewView; uid: string }>(`/api/reviews/${review.id}/findings`, { severity })
			set(next)
			setTimeout(() => document.getElementById(`f-${uid}`)?.scrollIntoView({ block: 'center' }), 50)
		})
	return (
		<>
			{SEVERITIES.map((s) => {
				const list = open.filter((f) => f.severity === s.id)
				return (
					list.length > 0 && (
						<section key={s.id} className="severity">
							<h2>{s.id === 'note' ? 'Notes' : s.label}</h2>
							{list.map((f) => (
								<FindingCard key={f.uid} finding={f} review={review} onChange={set} onUndo={onUndo} onAsk={onAsk} />
							))}
						</section>
					)
				)
			})}
			{open.length === 0 && <p className="side-empty">No findings. This version can be approved.</p>}
			{add.error && <Banner kind="bad">{add.error}</Banner>}
			<div className="add-finding">
				<button type="button" disabled={add.busy} onClick={() => addFinding('medium')}>
					Add a finding
				</button>
				<button type="button" disabled={add.busy} onClick={() => addFinding('note')}>
					Add a note
				</button>
			</div>
		</>
	)
}

function Preview({ review }: { review: ReviewView }) {
	const { data, error } = useLive<{ markdown: string }>(`/api/reviews/${encodeURIComponent(review.id)}/markdown`, (e) => e.type === 'review' && e.id === review.id)
	return (
		<div className="preview">
			<p className="panel-hint">
				<code>
					reviews/{review.module}/{review.fileName}
				</code>{' '}
				is always up to date with this page.
				{review.lint.length > 0 && ` Formatting: ${review.lint.map((l) => `line ${l.line}, ${l.message}`).join('; ')}`}
			</p>
			{error && <Banner kind="bad">{error}</Banner>}
			{data && <Markdown text={data.markdown} />}
		</div>
	)
}

/** An older review file. */
export function FilePage({ module, name, state }: { module: string; name: string; state: string | undefined }) {
	const { data, error } = useLive<{ markdown: string; sent: boolean; problems: string[] }>(`/api/files/${encodeURIComponent(module)}/${encodeURIComponent(name)}`, () => false)
	const action = useAction()
	const path = `${module}/${name}`
	return (
		<main className="page">
			{error && <Banner kind="bad">{error}</Banner>}
			{action.error && <Banner kind="bad">{action.error}</Banner>}
			{data && !data.sent && (
				<Banner kind="info">
					{state === 'left-queue' ? "This version is no longer waiting in the portal, but the tracker doesn't say that your review was sent." : 'This review was written before, and not sent yet.'}
					<span className="banner-actions">
						{data.problems.length === 0 && (
							<button
								type="button"
								disabled={action.busy}
								onClick={() => action.run(async () => go(link('review', (await api.post(`/api/files/${encodeURIComponent(module)}/${encodeURIComponent(name)}/open`)).id).slice(1)))}
							>
								Edit here
							</button>
						)}
						<button type="button" disabled={action.busy} onClick={() => action.run(() => api.post('/api/settle', { module, file: path }))}>
							Mark as sent
						</button>
					</span>
				</Banner>
			)}
			{data && (
				<div className="preview">
					<Markdown text={data.markdown} />
				</div>
			)}
		</main>
	)
}
