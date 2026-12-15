import { useState } from 'react'
import type { ModuleGroup, Scope, Thread, Workspace } from '../shared/types.ts'
import { api } from './api.ts'
import { reviewerName } from './Reviewer.tsx'
import { Banner, ago, useAction, useTitle } from './ui.tsx'
import { SCOPES } from './VersionPage.tsx'

const keyOf = (t: Thread) => `${t.module}@${t.tag}`
const several = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`

/** Pick versions, or a number of modules, and review them all. */
export function SeveralPage({ groups, workspace }: { groups: ModuleGroup[] | undefined; workspace: Workspace | undefined }) {
	const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
	const [number, setNumber] = useState(5)
	const [found, setFound] = useState<string>()
	const [scope, setScope] = useState<Scope>()
	const look = useAction()
	const start = useAction()
	const all = useAction()
	useTitle('Review several')
	if (!groups) return <main className="page" aria-busy="true" />

	const user = workspace?.user
	const threads = groups.flatMap((g) => g.threads)
	const count = (...states: string[]) => threads.filter((t) => states.includes(t.state)).length
	const [running, queued, stopped] = [count('running'), count('queued'), count('stopped')]
	const notAssigned = threads.filter((t) => t.notAssigned).length
	const modules = groups
		// Oldest first, also within a module.
		.map((g) => ({ ...g, waiting: g.threads.filter((t) => t.state === 'to-review' || t.state === 'resubmitted').reverse() }))
		.filter((g) => g.waiting.length > 0)
		.sort((a, b) => a.waiting[0]!.submittedAt!.localeCompare(b.waiting[0]!.submittedAt!))
	const chosen = modules.flatMap((g) => g.waiting.filter((t) => picked.has(keyOf(t))))
	const chosenModules = new Set(chosen.map((t) => t.module)).size

	const pickOldest = () =>
		look.run(async () => {
			setFound(undefined)
			const reviewers = await api.post<Record<string, string | null>>('/api/reviewers')
			const free = modules.filter((g) => reviewers[g.module] === null).slice(0, number)
			setPicked(new Set(free.flatMap((g) => g.waiting.map(keyOf))))
			if (free.length < number) setFound(free.length === 0 ? 'Every waiting module has a reviewer.' : `Only ${several(free.length, 'module')} had no reviewer.`)
		})
	const toggle = (t: Thread) => {
		const next = new Set(picked)
		if (!next.delete(keyOf(t))) next.add(keyOf(t))
		setPicked(next)
	}

	return (
		<main className="page several">
			<header className="page-head">
				<h1>Review several</h1>
				<p>Tick versions, or let the app pick the oldest modules that nobody reviews yet.</p>
			</header>
			{running + queued + stopped + notAssigned > 0 && (
				<Banner kind={notAssigned > 0 ? 'bad' : 'info'}>
					{running > 0 && `${running} running. `}
					{queued > 0 && `${queued} waiting. `}
					{stopped > 0 && `${stopped} stopped. `}
					{notAssigned > 0 && `${several(notAssigned, 'review')} didn't start, because you couldn't be made the reviewer. `}
					<span className="banner-actions">
						{running + queued > 0 && (
							<button type="button" disabled={all.busy} onClick={() => all.run(() => api.post('/api/stop-all'))}>
								Stop all
							</button>
						)}
						{stopped + notAssigned > 0 && (
							<button type="button" disabled={all.busy} onClick={() => all.run(() => api.post('/api/resume-all'))}>
								{stopped === 0 ? 'Try again' : 'Resume all'}
							</button>
						)}
					</span>
				</Banner>
			)}
			<form
				className="pick"
				onSubmit={(e) => {
					e.preventDefault()
					pickOldest()
				}}
			>
				<label>
					Pick the oldest <input type="number" min={1} max={99} value={number} onChange={(e) => setNumber(Number(e.target.value))} /> modules without a reviewer
				</label>
				<button type="submit" disabled={look.busy || !(number >= 1)}>
					{look.busy ? 'Looking up reviewers…' : 'Pick'}
				</button>
			</form>
			<p className="panel-hint">{found ?? 'Claude reads the reviewers from the portal in your browser first. That takes about half a minute.'}</p>
			{look.error && <Banner kind="bad">The reviewers couldn't be read: {look.error}</Banner>}

			{modules.length === 0 ? (
				<p className="side-empty">Nothing is waiting for review.</p>
			) : (
				<ul className="several-list">
					{modules.map((g) => (
						<li key={g.module}>
							<h2>{g.module}</h2>
							<span className="several-reviewer">{g.assigning ? 'Assigning you…' : g.reviewer === null ? 'No reviewer' : reviewerName(g.reviewer, user)}</span>
							{g.waiting.map((t) => (
								<label key={t.tag}>
									<input type="checkbox" checked={picked.has(keyOf(t))} onChange={() => toggle(t)} />
									<span className="thread-tag">{t.tag}</span>
									<span className="thread-state">{t.state === 'resubmitted' ? 'Submitted again' : t.newModule ? 'New module' : ''}</span>
									<span className="thread-age">{ago(t.submittedAt)}</span>
								</label>
							))}
						</li>
					))}
				</ul>
			)}

			<form
				className="several-start"
				onSubmit={(e) => {
					e.preventDefault()
					start.run(async () => {
						await api.post('/api/reviews/several', { versions: chosen.map((t) => ({ module: t.module, tag: t.tag })), scope: scope ?? workspace?.settings.defaultScope })
						setPicked(new Set())
					})
				}}
			>
				{start.error && <Banner kind="bad">{start.error}</Banner>}
				<p>
					{chosen.length === 0 ? 'Nothing picked yet' : `${several(chosen.length, 'version')} of ${several(chosenModules, 'module')}`}
					{chosen.length > 0 && (
						<button type="button" className="more" onClick={() => setPicked(new Set())}>
							Clear
						</button>
					)}
				</p>
				<label>
					<span className="sr">What to look at</span>
					<select value={scope ?? workspace?.settings.defaultScope ?? 'tag'} onChange={(e) => setScope(e.target.value as Scope)}>
						{SCOPES.map((s) => (
							<option key={s.id} value={s.id}>
								{s.label}
							</option>
						))}
					</select>
				</label>
				<button type="submit" className="primary" disabled={chosen.length === 0 || start.busy}>
					Start {chosen.length > 1 ? `${chosen.length} reviews` : 'review'}
				</button>
				<p className="panel-hint">
					Each one first makes you the reviewer. Modules that somebody else reviews are skipped. {workspace && `${several(workspace.settings.parallelReviews, 'review')} at a time, the others wait.`}{' '}
					<a href="#/settings">Change</a>
				</p>
			</form>
		</main>
	)
}
