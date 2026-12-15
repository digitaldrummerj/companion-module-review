import { useState } from 'react'
import type { ModuleGroup, Scope, Thread, Workspace } from '../shared/types.ts'
import { api } from './api.ts'
import { Reviewer } from './Reviewer.tsx'
import { Banner, date, go, link, statusOf, useAction } from './ui.tsx'

export const SCOPES: { id: Scope; label: string; hint: string }[] = [
	{ id: 'tag', label: 'What changed', hint: 'Only what this release changed. The usual choice.' },
	{ id: 'module', label: 'The whole module', hint: 'Everything, without telling new and old problems apart.' },
	{ id: 'both', label: 'The whole module, old and new apart', hint: 'Everything, and each finding says whether it is new.' },
]

/** A version that is waiting for review. */
export function VersionPage({ thread, group, workspace }: { thread: Thread; group: ModuleGroup; workspace: Workspace | undefined }) {
	const [picked, setPicked] = useState<Scope>()
	const scope = picked ?? workspace?.settings.defaultScope ?? 'tag'
	const action = useAction()
	const earlier = group.threads.filter((t) => t !== thread && t.files.length > 0)
	return (
		<main className="page narrow">
			<header className="page-head">
				<div className="page-title">
					<h1>
						{thread.module} <span>{thread.tag}</span>
					</h1>
				</div>
				<p>
					{statusOf(thread, group.reviewer).hint}.{thread.submittedAt && ` Submitted ${date(thread.submittedAt)}.`}
				</p>
				<div className="reviewer">
					{group.reviewer && 'Reviewer:'} <Reviewer group={group} user={workspace?.user} />
				</div>
				<p className="links">
					<a href={`https://developer.bitfocus.io/modules/companion-connection/manage/${thread.module}`} target="_blank" rel="noopener noreferrer">
						Open in the portal
					</a>
					<a href={`https://github.com/bitfocus/companion-module-${thread.module}/tree/${thread.tag}`} target="_blank" rel="noopener noreferrer">
						Code on GitHub
					</a>
				</p>
			</header>
			{thread.state !== 'taken' && (
				<form
					onSubmit={(e) => {
						e.preventDefault()
						action.run(async () => go(link('review', (await api.post('/api/reviews', { module: thread.module, tag: thread.tag, scope })).id).slice(1)))
					}}
				>
					<fieldset className="choices">
						<legend>What to look at</legend>
						{SCOPES.map((s) => (
							<label key={s.id}>
								<input type="radio" name="scope" checked={scope === s.id} onChange={() => setPicked(s.id)} />
								<span>
									<b>{s.label}</b>
									<small>{s.id === 'tag' && thread.newModule ? 'For a new module, that is everything.' : s.hint}</small>
								</span>
							</label>
						))}
					</fieldset>
					{action.error && <Banner kind="bad">{action.error}</Banner>}
					<button type="submit" className="primary" disabled={action.busy}>
						Start review
					</button>
					<p className="panel-hint">
						First you become the reviewer in the portal. If that doesn't work, the review doesn't start.{' '}
						{workspace?.settings.runBuild ? 'The module is also installed and built here, which runs its code on your computer.' : 'Building is turned off in the settings.'}
					</p>
				</form>
			)}
			{(earlier.length > 0 || thread.files.length > 0) && (
				<section>
					<h2>Earlier reviews</h2>
					<ul className="earlier">
						{[...(thread.files.length > 0 ? [thread] : []), ...earlier].flatMap((t) =>
							t.files.map((f) => (
								<li key={f}>
									<a href={link('file', ...f.split('/'))}>{t.tag}</a>
									{t.reviewedAt && <span>{date(t.reviewedAt)}</span>}
								</li>
							)),
						)}
					</ul>
				</section>
			)}
		</main>
	)
}
