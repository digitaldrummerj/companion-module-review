import { useEffect, useState } from 'react'
import type { AppSettings, DoctorCheck, Workspace } from '../shared/types.ts'
import { api } from './api.ts'
import { Banner, Markdown, useAction } from './ui.tsx'

export function SettingsPage({ workspace }: { workspace: Workspace | undefined }) {
	const [checks, setChecks] = useState<DoctorCheck[]>()
	const [form, setForm] = useState<AppSettings>()
	const [updated, setUpdated] = useState<string>()
	const look = useAction()
	const save = useAction()
	const templates = useAction()
	const check = () => look.run(async () => setChecks(await api.get<DoctorCheck[]>('/api/setup')))
	useEffect(() => {
		document.title = 'Settings'
		check()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])
	const s = form ?? workspace?.settings
	const change = (patch: Partial<AppSettings>) => s && setForm({ ...s, ...patch })
	const number = (key: 'parallelCalls' | 'parallelReviews' | 'minutesPerCall', label: string, hint: string, max: number) =>
		s && (
			<label className="field">
				{label}
				<input type="number" min={1} max={max} value={s[key]} onChange={(e) => change({ [key]: Number(e.target.value) })} />
				<small>{hint}</small>
			</label>
		)
	return (
		<main className="page narrow">
			<header className="page-head">
				<h1>Settings</h1>
			</header>
			<section>
				<h2>This computer</h2>
				{look.error && <Banner kind="bad">{look.error}</Banner>}
				<ul className="checks">
					{checks?.map((c) => (
						<li key={c.id} className={c.ok ? 'ok' : 'stops'}>
							<b>{c.label}</b> {c.detail}
							{!c.ok && c.fix && <Markdown text={c.fix} />}
						</li>
					))}
				</ul>
				<p className="button-row">
					<button type="button" onClick={check} disabled={look.busy}>
						{look.busy ? 'Checking…' : 'Check again'}
					</button>
					<button
						type="button"
						disabled={templates.busy}
						onClick={() => templates.run(async () => setUpdated((await api.post<{ output: string }>('/api/templates/update')).output || 'The templates are up to date.'))}
					>
						{templates.busy ? 'Updating…' : 'Update the module templates'}
					</button>
				</p>
				{templates.error && <Banner kind="bad">{templates.error}</Banner>}
				{updated && <pre className="message">{updated}</pre>}
			</section>
			{s && (
				<form
					onSubmit={(e) => {
						e.preventDefault()
						save.run(async () => {
							await api.put('/api/settings', s)
							setForm(undefined)
						})
					}}
				>
					<h2>Reviews</h2>
					<label className="field">
						Model
						<input value={s.model} onChange={(e) => change({ model: e.target.value })} placeholder="Your Claude default" />
						<small>For example opus or sonnet.</small>
					</label>
					<label className="field">
						Model for the second check
						<input value={s.verifyModel} onChange={(e) => change({ verifyModel: e.target.value })} placeholder="Same model" />
					</label>
					{number('parallelCalls', 'Claude calls at the same time', 'More is faster and reaches your plan limit sooner.', 8)}
					{number('parallelReviews', 'Reviews at the same time', 'The others wait.', 4)}
					{number('minutesPerCall', 'Minutes before a call is given up', 'A review can be resumed after that.', 60)}
					<label className="check">
						<input type="checkbox" checked={s.runBuild} onChange={(e) => change({ runBuild: e.target.checked })} />
						<span>
							<b>Install, build and test each module</b>
							<small>
								Finds modules that don't build, and shows Claude the installed packages. It runs the module's code on this computer
								{navigator.platform.startsWith('Mac') ? ', shut off from your files and passwords.' : '.'}
							</small>
						</span>
					</label>
					{save.error && <Banner kind="bad">{save.error}</Banner>}
					<button type="submit" className="primary" disabled={!form || save.busy}>
						{form ? 'Save' : 'Saved'}
					</button>
				</form>
			)}
			{workspace && (
				<section>
					<h2>Where things are</h2>
					<dl className="facts">
						<div>
							<dt>Folder</dt>
							<dd>{workspace.root}</dd>
						</div>
						<div>
							<dt>Branch</dt>
							<dd>{workspace.branch || 'Unknown'}</dd>
						</div>
						<div>
							<dt>GitHub</dt>
							<dd>{workspace.user ?? 'Not signed in'}</dd>
						</div>
					</dl>
				</section>
			)}
		</main>
	)
}
