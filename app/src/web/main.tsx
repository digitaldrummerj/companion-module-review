import '@fontsource-variable/schibsted-grotesk/index.css'
import '@fontsource/commit-mono/400.css'
import { createRoot } from 'react-dom/client'
import type { ModuleGroup, Workspace } from '../shared/types.ts'
import { useLive } from './api.ts'
import { FilePage, ReviewPage } from './ReviewPage.tsx'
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

function Page() {
	const place = usePlace()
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
		if (kind === 'review' && a) return <ReviewPage key={a} id={a} />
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
		if (kind === 'rules') return <RulesPage ruleId={place.slice(1).join('/')} />
		if (kind === 'settings') return <SettingsPage workspace={workspace} />
		return <Home groups={groups} workspace={workspace} />
	}
	return (
		<div className={`app ${kind ? 'has-page' : ''}`}>
			<Sidebar groups={groups} workspace={workspace} current={current} />
			<button type="button" className="quiet to-list" onClick={() => go('/')}>
				All reviews
			</button>
			{page()}
		</div>
	)
}

createRoot(document.getElementById('root')!).render(<Page />)
