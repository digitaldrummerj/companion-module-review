import '@fontsource-variable/schibsted-grotesk/index.css'
import '@fontsource/commit-mono/400.css'
import { useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { ModuleGroup, Thread, Workspace } from '../shared/types.ts'
import { useLive } from './api.ts'
import { FilePage, ReviewPage } from './ReviewPage.tsx'
import { SeveralPage } from './SeveralPage.tsx'
import { RulesPage } from './RulesPage.tsx'
import { SettingsPage } from './SettingsPage.tsx'
import { Sidebar } from './Sidebar.tsx'
import './style.css'
import { Banner, go, usePlace } from './ui.tsx'
import { VersionPage } from './VersionPage.tsx'

function Home({ groups, workspace }: { groups: ModuleGroup[] | undefined; workspace: Workspace | undefined }) {
	const threads = (groups ?? []).flatMap((g) => g.threads)
	const count = (...states: string[]) => threads.filter((t) => states.includes(t.state)).length
	const [todo, ready] = [count('to-review', 'resubmitted'), count('editing', 'sent', 'failed', 'stopped')]
	if (!groups) return <main className="page" aria-busy="true" />
	return (
		<main className="page narrow home">
			<h1>{ready > 0 ? `${ready} ${ready === 1 ? 'review needs' : 'reviews need'} you` : todo > 0 ? `${todo} ${todo === 1 ? 'version is' : 'versions are'} waiting` : 'Nothing is waiting'}</h1>
			<p>{todo + ready > 0 ? 'Pick one on the left. The oldest is at the top, in the same order as the portal.' : 'New submissions show up on the left.'}</p>
			{workspace && workspace.branch !== 'main' && (
				<Banner kind="warn">
					This folder is on branch <b>{workspace.branch}</b>. You can review and edit, but reviews are only sent from <b>main</b>.
				</Banner>
			)}
		</main>
	)
}

/** What the Back button of the rules calls the place it leads to. */
function nameOf([kind, a, b]: string[], groups: ModuleGroup[] | undefined): string {
	const find = (is: (t: Thread) => boolean) => groups?.flatMap((g) => g.threads).find(is)
	const thread = kind === 'review' ? find((t) => t.reviewId === a) : kind === 'file' ? find((t) => t.files.includes(`${a}/${b}`)) : undefined
	if (thread) return `${thread.module} ${thread.tag}`
	if (kind === 'review') return 'the review'
	if (kind === 'file' && a) return a
	if (kind === 'version') return `${a} ${b}`
	return kind === 'settings' ? 'settings' : kind === 'several' ? 'several reviews' : 'all reviews'
}

function Page() {
	const { behind: place, rule } = usePlace()
	const { data: groups, error } = useLive<ModuleGroup[]>('/api/threads', (e) => e.type !== 'workspace' && e.type !== 'rules')
	const { data: workspace } = useLive<Workspace>('/api/workspace', (e) => e.type === 'workspace')
	const [kind, a, b] = place
	const current = `#/${place.map(encodeURIComponent).join('/')}`
	const group = groups?.find((g) => g.module === a)

	const page = () => {
		if (error && !groups)
			return (
				<main className="page">
					<Banner kind="bad">{error}</Banner>
				</main>
			)
		if (kind === 'review' && a) return <ReviewPage key={a} id={a} groups={groups} workspace={workspace} />
		if (kind === 'file' && a && b) return <FilePage key={b} module={a} name={b} state={group?.threads.find((t) => t.files.includes(`${a}/${b}`))?.state} />
		if (kind === 'version' && a && b) {
			const thread = group?.threads.find((t) => t.tag === b)
			if (thread && group) return <VersionPage key={`${a}@${b}`} thread={thread} group={group} workspace={workspace} />
			return (
				<main className="page">
					{groups && (
						<Banner kind="info">
							{a} {b} is no longer in the queue.
						</Banner>
					)}
				</main>
			)
		}
		if (kind === 'several') return <SeveralPage groups={groups} workspace={workspace} />
		if (kind === 'settings') return <SettingsPage groups={groups} workspace={workspace} />
		return <Home groups={groups} workspace={workspace} />
	}
	// Back from the rules, the keyboard goes on where it was.
	const inRules = rule !== undefined
	const cameFrom = useRef<Element>(null)
	useLayoutEffect(() => {
		if (inRules) cameFrom.current = document.activeElement
		else if (cameFrom.current instanceof HTMLElement) cameFrom.current.focus({ preventScroll: true })
	}, [inRules])
	return (
		<>
			<div className={`app ${kind ? 'has-page' : ''}`} inert={inRules}>
				<Sidebar groups={groups} workspace={workspace} current={current} />
				<button type="button" className="quiet to-list" onClick={() => go('/')}>
					All reviews
				</button>
				{page()}
			</div>
			{inRules && <RulesPage ruleId={rule} back={current} backTo={nameOf(place, groups)} />}
		</>
	)
}

createRoot(document.getElementById('root')!).render(<Page />)
