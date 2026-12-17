import { useEffect, useState } from 'react'
import { MOST_REVIEWS } from '../shared/types.ts'
import type { AppSettings, DoctorCheck, ModuleGroup, Workspace } from '../shared/types.ts'
import { api } from './api.ts'
import { pausedIn } from './ResumeAll.tsx'
import { Banner, Markdown, useAction, useTitle } from './ui.tsx'

const MODELS = [
	{ id: '', label: 'Recommended: the default of your Claude plan' },
	{ id: 'opus', label: 'Opus: the most thorough' },
	{ id: 'sonnet', label: 'Sonnet: faster, and uses less of your plan' },
]
const EFFORTS: { id: AppSettings['effort']; label: string }[] = [
	{ id: '', label: "Recommended: the model's own default" },
	{ id: 'low', label: 'Low: quick, may miss things' },
	{ id: 'medium', label: 'Medium' },
	{ id: 'high', label: 'High' },
	{ id: 'xhigh', label: 'Extra high' },
	{ id: 'max', label: 'Max: thinks longest, and uses the most of your plan' },
]
const PLACES = [
	['root', 'Everything', ''],
	['reviews', 'Review files', '/reviews'],
	['rules', 'Rules', '/rules'],
	['modules', 'Code of the modules', '/.review-data/modules'],
] as const

export function SettingsPage({ groups, workspace }: { groups: ModuleGroup[] | undefined; workspace: Workspace | undefined }) {
	const [checks, setChecks] = useState<DoctorCheck[]>()
	const [form, setForm] = useState<AppSettings>()
	const [updated, setUpdated] = useState<string>()
	const look = useAction()
	const save = useAction()
	const templates = useAction()
	const open = useAction()
	const check = () => look.run(async () => setChecks(await api.get<DoctorCheck[]>('/api/setup')))
	useTitle('Settings')
	useEffect(() => {
		check()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])
	const paused = pausedIn(groups).length
	const updateTemplates = (resume: boolean) =>
		templates.run(async () => {
			setUpdated(undefined)
			const { output } = await api.post<{ output: string }>('/api/templates/update', { resume })
			// What the script says at the end, to run the reviews again, is already happening then.
			setUpdated(resume || !output ? `The templates are up to date.${resume ? ' The reviews go on.' : ''}` : output)
		})
	const s = form ?? workspace?.settings
	const change = (patch: Partial<AppSettings>) => s && setForm({ ...s, ...patch })
	const files = workspace?.platform === 'darwin' ? 'Finder' : workspace?.platform === 'win32' ? 'Explorer' : 'the file manager'
	return (
		<main className="page narrow">
			<header className="page-head">
				<h1>Settings</h1>
			</header>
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
					<p>Leave model and effort on Recommended to start with. Reviews miss things? Pick a higher effort. You reach your plan limit too often? Pick Sonnet, or a lower effort.</p>
					<label className="field">
						Model
						<select value={s.model} onChange={(e) => change({ model: e.target.value })}>
							{!MODELS.some((m) => m.id === s.model) && <option value={s.model}>{s.model}</option>}
							{MODELS.map((m) => (
								<option key={m.id} value={m.id}>
									{m.label}
								</option>
							))}
						</select>
					</label>
					<label className="field">
						Effort
						<select value={s.effort} onChange={(e) => change({ effort: e.target.value as AppSettings['effort'] })}>
							{EFFORTS.map((x) => (
								<option key={x.id} value={x.id}>
									{x.label}
								</option>
							))}
						</select>
						<small>How long Claude thinks before it answers.</small>
					</label>
					<label className="field">
						Reviews at the same time
						<input type="number" min={1} max={MOST_REVIEWS} value={s.parallelReviews} onChange={(e) => change({ parallelReviews: Number(e.target.value) })} />
						<small>Up to {MOST_REVIEWS}. The others wait their turn.</small>
					</label>
					<label className="check">
						<input type="checkbox" checked={s.runBuild} onChange={(e) => change({ runBuild: e.target.checked })} />
						<span>
							<b>Install, build and test each module</b>
							<small>
								Finds modules that don't build or whose tests fail. It runs the module's code on this computer
								{workspace?.platform === 'darwin' ? ', shut off from your files and passwords.' : '.'}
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
					<ul className="places">
						{PLACES.map(([id, name, path]) => (
							<li key={id}>
								<div>
									<b>{name}</b>
									<small>
										{workspace.root}
										{path}
									</small>
								</div>
								<button type="button" disabled={open.busy} onClick={() => open.run(() => api.post('/api/open-folder', { folder: id }))}>
									Open in {files}
								</button>
							</li>
						))}
					</ul>
					{open.error && <Banner kind="bad">{open.error}</Banner>}
					<dl className="facts">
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
					<button type="button" disabled={templates.busy} onClick={() => updateTemplates(false)}>
						{templates.busy ? 'Updating…' : 'Update the module templates'}
					</button>
					<button type="button" disabled={templates.busy || paused === 0} title={paused === 0 ? 'No review stopped or failed' : undefined} onClick={() => updateTemplates(true)}>
						Update templates and resume {paused === 0 ? 'the reviews' : paused === 1 ? '1 review' : `${paused} reviews`}
					</button>
				</p>
				{templates.error && <Banner kind="bad">{templates.error}</Banner>}
				{updated && <pre className="message">{updated}</pre>}
			</section>
		</main>
	)
}
