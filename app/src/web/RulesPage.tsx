import { useEffect, useMemo, useRef, useState } from 'react'
import { SEVERITIES } from '../shared/types.ts'
import type { Dismissal, EffectiveRule, RuleSetting, Severity } from '../shared/types.ts'
import { api, useLive } from './api.ts'
import { Banner, FindingKey, Markdown, go, link, useAction, useTitle } from './ui.tsx'

interface RulesAnswer {
	rules: EffectiveRule[]
	groups: { id: string; title: string }[]
	dismissed: Dismissal[]
	modules: string[]
}

const CATEGORIES: Record<string, string> = {
	lifecycle: 'Connection',
	behaviour: 'Behaviour',
	definitions: 'Actions, feedbacks and presets',
	'first-release': 'First release',
	docs: 'Help page',
	language: 'Language',
	template: 'Template',
	package: 'package.json',
	manifest: 'Manifest',
	build: 'Build and tests',
	'api-v1': 'Companion API 1',
	'api-v2': 'Companion API 2',
	open: 'Everything else',
}
const CHECKS = { script: 'A script checks this', ai: 'Claude checks this', 'script-then-ai': 'A script finds suspicious places, Claude checks them' } as const
const SECTIONS = [
	['whatGoesWrong', 'What goes wrong'],
	['bad', 'Bad'],
	['good', 'Good'],
	['notAFinding', 'Not a finding'],
	['howToCheck', 'How to check'],
	['howToFix', 'How to fix'],
] as const

const label = (s: Severity | 'varies') => (s === 'varies' ? 'Depends on the case' : SEVERITIES.find((x) => x.id === s)!.label)

function Change({ rule, module, onSaved }: { rule: EffectiveRule; module: string; onSaved: () => void }) {
	const here = module ? rule.settingFrom === 'module' : rule.settingFrom === 'everywhere'
	const [severity, setSeverity] = useState<string>((here && rule.setting?.severity) || '')
	const [reason, setReason] = useState((here && rule.setting?.reason) || '')
	const [note, setNote] = useState((here && rule.setting?.note) || '')
	const action = useAction()
	return (
		<form
			className="rule-change"
			onSubmit={(e) => {
				e.preventDefault()
				const setting: RuleSetting = { severity: (severity || undefined) as RuleSetting['severity'], reason: reason || undefined, note: note || undefined }
				action.run(async () => {
					await api.put('/api/rules', { rule: rule.id, module: module || undefined, setting })
					onSaved()
				})
			}}
		>
			<h3>Change it {module ? `for ${module}` : 'for every module'}</h3>
			<label className="field">
				Severity
				<select value={severity} onChange={(e) => setSeverity(e.target.value)}>
					<option value="">{module ? 'Same as for every module' : `Standard (${rule.offByDefault ? 'off' : label(rule.defaultSeverity).toLowerCase()})`}</option>
					<option value="off">Off</option>
					{rule.offByDefault && <option value="on">On</option>}
					{SEVERITIES.map((s) => (
						<option key={s.id} value={s.id}>
							{s.label}
						</option>
					))}
				</select>
			</label>
			<label className="field">
				Reason
				<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why this is different" />
			</label>
			{rule.check !== 'script' && (
				<label className="field">
					Extra guidance for Claude
					<textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: the device sends its state only once" />
				</label>
			)}
			{action.error && <Banner kind="bad">{action.error}</Banner>}
			<button type="submit" disabled={action.busy}>
				Save
			</button>
			<p className="panel-hint">
				Saved in <code>rules/{module ? `modules/${module}.yml` : 'settings.yml'}</code>. Counts from the next review on.
			</p>
		</form>
	)
}

/** The rules, over the whole window. `back` is the page they were opened from. */
export function RulesPage({ ruleId, back, backTo }: { ruleId: string; back: string; backTo: string }) {
	const [module, setModule] = useState('')
	const [search, setSearch] = useState('')
	const { data, error, reload } = useLive<RulesAnswer>(`/api/rules${module ? `?module=${encodeURIComponent(module)}` : ''}`, (e) => e.type === 'rules')
	const groups = useMemo(() => {
		const words = search.toLowerCase().split(/\s+/).filter(Boolean)
		const found = (data?.rules ?? []).filter((r) => words.every((w) => `${r.file} ${r.id} ${r.title}`.toLowerCase().includes(w))).sort((a, b) => Number(a.number) - Number(b.number))
		const order = Object.keys(CATEGORIES)
		return Object.entries(Object.groupBy(found, (r) => r.category)).sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99)) as [string, EffectiveRule[]][]
	}, [data, search])
	const rule = data?.rules.find((r) => r.id === ruleId)
	useTitle(rule ? `${rule.number} ${rule.title}` : 'Rules', 'rules')
	// A rule opened from a finding can be far down the list.
	const list = useRef<HTMLElement>(null)
	useEffect(() => {
		list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
	}, [rule?.id])

	return (
		<div className="rules-page">
			<header className="rules-head">
				<a className="button" href={back}>
					<span aria-hidden="true">←</span> Back to {backTo}
				</a>
				<h1>Rules</h1>
				<label>
					Show settings for
					<select value={module} onChange={(e) => setModule(e.target.value)}>
						<option value="">Every module</option>
						{data?.modules.map((m) => (
							<option key={m}>{m}</option>
						))}
					</select>
				</label>
				<label className="search">
					<span className="sr">Find a rule</span>
					<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Number, title or file name" />
				</label>
			</header>
			<nav className="rules-list" aria-label="Rules" ref={list}>
				{error && <Banner kind="bad">{error}</Banner>}
				{groups.map(([category, rules]) => (
					<section key={category}>
						<h2>{CATEGORIES[category] ?? category}</h2>
						<ul>
							{rules.map((r) => (
								<li key={r.id}>
									<a href={link('rules', ...r.id.split('/'))} aria-current={r.id === ruleId ? 'page' : undefined} className={r.on ? undefined : 'off'}>
										<span className={`key sev-${r.severity}`} aria-hidden="true" />
										<span className="rule-number">{r.number}</span>
										<span className="rule-name">{r.title}</span>
										{!r.on && <small>Off</small>}
										{r.on && r.settingFrom && <small>Changed</small>}
									</a>
								</li>
							))}
						</ul>
					</section>
				))}
				{data && data.dismissed.length > 0 && (
					<section>
						<h2>Never reported for {module}</h2>
						<ul className="dismissed">
							{data.dismissed.map((d, i) => (
								<li key={i}>
									{d.about}
									{d.reason && <p className="step-note">{d.reason}</p>}
								</li>
							))}
						</ul>
					</section>
				)}
				{data && groups.length === 0 && <p className="side-empty">No rule matches.</p>}
			</nav>
			{rule ? (
				<main className="rule" key={`${rule.id}|${module}`}>
					<button type="button" className="quiet all-rules" onClick={() => go('/rules')}>
						All rules
					</button>
					<h2 className="rule-title">
						<span className="rule-number">{rule.number}</span> {rule.title}
					</h2>
					<p className="finding-meta">
						{rule.severity === 'varies' ? null : <FindingKey severity={rule.severity} id={label(rule.severity)} />}
						{rule.severity === 'varies' && <span>{label('varies')}</span>}
						<span>{CHECKS[rule.check]}</span>
						<code>{rule.file}</code>
					</p>
					{!rule.on && (
						<Banner kind="info">
							Doesn't run{module ? ` for ${module}` : ''}: {rule.offReason}
						</Banner>
					)}
					{rule.on && rule.settingFrom && rule.setting?.reason && <Banner kind="info">{rule.setting.reason}</Banner>}
					{SECTIONS.map(
						([key, title]) =>
							rule.sections[key] && (
								<section key={key} className={`rule-section ${key}`}>
									<h3>{title}</h3>
									<Markdown text={rule.sections[key]} />
								</section>
							),
					)}
					<Change rule={rule} module={module} onSaved={reload} />
				</main>
			) : (
				<main className="rule empty">
					<p>Pick a rule to see what it looks for, with a bad and a good example.</p>
				</main>
			)}
		</div>
	)
}
