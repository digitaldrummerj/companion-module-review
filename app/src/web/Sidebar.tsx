import { useMemo, useState } from 'react'
import { isSettled } from '../shared/types.ts'
import type { ModuleGroup, Thread, Workspace } from '../shared/types.ts'
import { api, useConnected } from './api.ts'
import { Icon } from './Icon.tsx'
import { ResumeAll, pausedIn, whyPaused } from './ResumeAll.tsx'
import { ago, link, statusOf, useAction } from './ui.tsx'

export const threadLink = (t: Thread): string =>
	t.reviewId ? link('review', t.reviewId) : t.files[0] && t.state !== 'to-review' ? link('file', ...t.files[0].split('/')) : link('version', t.module, t.tag)

function ThreadRow({ thread, current, reviewer }: { thread: Thread; current: string; reviewer: string | null | undefined }) {
	const href = threadLink(thread)
	const { label, hint, icon, tone } = statusOf(thread, reviewer)
	return (
		<a className="thread" href={href} aria-current={href === current ? 'page' : undefined} title={hint}>
			<Icon name={icon} tone={tone} />
			<span className="thread-tag">{thread.tag}</span>
			<span className={`thread-state ${isSettled(thread) ? '' : (tone ?? '')}`}>{label}</span>
			<span className="thread-age">{ago(thread.submittedAt ?? thread.reviewedAt)}</span>
		</a>
	)
}

function Group({ group, current, all }: { group: ModuleGroup; current: string; all: boolean }) {
	const active = group.threads.filter((t) => !isSettled(t))
	const settled = group.threads.filter(isSettled)
	const hasCurrent = settled.some((t) => threadLink(t) === current)
	const [more, setMore] = useState(false)
	const open = all || more || hasCurrent
	return (
		<li className="group">
			<div className="group-head">
				<h3>{group.module}</h3>
				{!all && settled.length > 0 && !hasCurrent && (
					<button type="button" className="more" onClick={() => setMore(!more)} aria-expanded={more} title="Versions you already sent a review for">
						{more ? 'Hide settled' : `${settled.length} settled`}
					</button>
				)}
			</div>
			{active.map((t) => (
				<ThreadRow key={t.tag} thread={t} current={current} reviewer={group.reviewer} />
			))}
			{open && settled.map((t) => <ThreadRow key={t.tag} thread={t} current={current} reviewer={group.reviewer} />)}
		</li>
	)
}

export function Sidebar({ groups, workspace, current }: { groups: ModuleGroup[] | undefined; workspace: Workspace | undefined; current: string }) {
	const [search, setSearch] = useState('')
	const [showSettled, setShowSettled] = useState(false)
	const refresh = useAction()
	const connected = useConnected()
	const { active, settled } = useMemo(() => {
		const words = search.toLowerCase().split(/\s+/).filter(Boolean)
		const found = (groups ?? []).filter((g) => words.every((w) => g.module.toLowerCase().includes(w) || g.threads.some((t) => t.tag.toLowerCase().includes(w))))
		return { active: found.filter((g) => g.waitingSince), settled: found.filter((g) => !g.waitingSince) }
	}, [groups, search])
	const openSettled = showSettled || (search !== '' && active.length === 0) || settled.some((g) => g.threads.some((t) => threadLink(t) === current))
	const usage = workspace?.usage
	const paused = pausedIn(groups)

	return (
		<nav className="sidebar" aria-label="Reviews">
			<div className="sidebar-head">
				<label className="search">
					<span className="sr">Find a module</span>
					<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a module" />
				</label>
				<button
					type="button"
					onClick={() => refresh.run(() => api.post('/api/queue/refresh'))}
					disabled={refresh.busy}
					title={workspace?.queueFetchedAt ? `Read ${ago(workspace.queueFetchedAt)} ago` : 'Not read yet'}
				>
					{refresh.busy ? 'Reading…' : 'Refresh'}
				</button>
			</div>
			<a className="button several-link" href="#/several" aria-current={current === '#/several' ? 'page' : undefined}>
				Review several
			</a>
			{/* A single one has its own Resume button. The page for several shows this itself. */}
			{paused.length > 1 && current !== '#/several' && (
				<div className="side-paused" role="status">
					<p>{whyPaused(paused)}</p>
					<ResumeAll paused={paused} />
				</div>
			)}
			{!connected && (
				<p className="side-problem">
					The app isn't running. Start it with <code>npm start</code>. Your edits are kept.
				</p>
			)}
			{(workspace?.queueError ?? refresh.error) && <p className="side-problem">The queue couldn't be read: {workspace?.queueError ?? refresh.error}</p>}

			<div className="thread-list">
				{groups && active.length === 0 && <p className="side-empty">{search ? 'No open review matches.' : 'Nothing is waiting for review.'}</p>}
				<ul>
					{active.map((g) => (
						<Group key={g.module} group={g} current={current} all={false} />
					))}
				</ul>
				{settled.length > 0 && (
					<>
						<button type="button" className="settled-toggle" aria-expanded={openSettled} onClick={() => setShowSettled(!showSettled)}>
							<Icon name="chevron" />
							Settled
							<span className="thread-age">{settled.length} modules</span>
						</button>
						{openSettled && (
							<ul className="settled">
								{settled.map((g) => (
									<Group key={g.module} group={g} current={current} all />
								))}
							</ul>
						)}
					</>
				)}
			</div>

			<footer className="sidebar-foot">
				<a href="#/rules">Rules</a>
				<a href="#/settings" aria-current={current === '#/settings' ? 'page' : undefined}>
					Settings
				</a>
				{usage && (
					<span className="usage" title={`Your Claude plan, ${usage.window.replace(/_/g, ' ')} limit${usage.resetsAt ? `. Resets ${new Date(usage.resetsAt).toLocaleString()}` : ''}`}>
						Plan {Math.round(usage.utilization * 100)}% used
					</span>
				)}
			</footer>
		</nav>
	)
}
