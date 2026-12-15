import { useState } from 'react'
import type { RunStep } from '../shared/types.ts'
import { api } from './api.ts'
import type { ReviewView } from './api.ts'
import { EditText } from './EditText.tsx'
import { Icon } from './Icon.tsx'
import { Banner, FindingKey, Markdown, ago, link, useAction } from './ui.tsx'

const RESULT = { ok: 'Fine', violated: 'Finding', 'not-applicable': "Doesn't apply", 'not-reported': 'No answer' } as const
const ICONS = { waiting: 'dot', running: 'spinner', done: 'check', failed: 'failed', skipped: 'dash' } as const
const STATUS = { waiting: 'Waiting', running: 'Running', done: 'Done', failed: 'Failed', skipped: 'Skipped' } as const

function Step({ step }: { step: RunStep }) {
	const [open, setOpen] = useState(false)
	const rules = step.rules ?? []
	const unusual = rules.filter((r) => r.result !== 'ok')
	return (
		<li className={`step ${step.status}`}>
			<Icon name={ICONS[step.status]} tone={step.status === 'failed' ? 'red' : step.status === 'done' ? 'green' : step.status === 'running' ? 'blue' : ''} />
			<div>
				<p className="step-label">
					{step.label}
					<span className="sr">: {STATUS[step.status]}</span>
				</p>
				{step.status === 'running' && step.startedAt && (
					<p className="step-note">
						{step.activity ?? 'Working'} <span className="thread-age">{ago(step.startedAt)}</span>
					</p>
				)}
				{step.status !== 'running' && step.message && <p className="step-note">{step.message}</p>}
				{rules.length > 0 && (
					<button type="button" className="more" aria-expanded={open} onClick={() => setOpen(!open)}>
						{open ? 'Hide rules' : `${rules.length} rules`}
					</button>
				)}
				{open && (
					<ul className="coverage">
						{[...unusual, ...rules.filter((r) => r.result === 'ok')].map((r) => (
							<li key={r.ruleId} className={r.result}>
								<a href={link('rules', ...r.ruleId.split('/'))}>{r.ruleId}</a>
								<span>{RESULT[r.result]}</span>
							</li>
						))}
					</ul>
				)}
			</div>
		</li>
	)
}

export function RunPanel({ review, onChange }: { review: ReviewView; onChange: (r: ReviewView) => void }) {
	const dropped = review.findings.filter((f) => f.status === 'dropped')
	const assumptions = review.assumptions.filter((a) => a.findings.some((uid) => review.ids[uid]))
	const action = useAction()
	const [showAll, setShowAll] = useState(false)
	const by = { verifier: 'Second check', engine: 'Out of scope', merge: 'Merged', reviewer: 'You' } as const
	return (
		<aside className="run-panel" aria-label="About this review">
			{action.error && <Banner kind="bad">{action.error}</Banner>}
			{assumptions.length > 0 && (
				<section>
					<h3>Assumptions</h3>
					<p className="panel-hint">Claude couldn't check these. Correct or remove what's wrong.</p>
					<ol className="assumptions">
						{assumptions.map((a) => (
							<li key={a.uid}>
								<EditText
									name={`${review.id}/${a.uid}/text`}
									label="assumption"
									value={a.text}
									placeholder="Assumption"
									onSave={async (text, leaving) => onChange(await api.patch(`/api/reviews/${review.id}/assumptions/${a.uid}`, { text }, leaving))}
								/>
								<p className="step-note">
									Affects{' '}
									{a.findings
										.map((uid) => review.ids[uid])
										.filter(Boolean)
										.join(', ')}
									. Based on: <Markdown text={a.basedOn} inline />
								</p>
								<button type="button" className="more" onClick={() => action.run(async () => onChange(await api.patch(`/api/reviews/${review.id}/assumptions/${a.uid}`, { remove: true })))}>
									Remove
								</button>
							</li>
						))}
					</ol>
				</section>
			)}
			{dropped.length > 0 && (
				<section>
					<h3>Dropped</h3>
					<ul className="dropped">
						{(showAll ? dropped : dropped.slice(0, 5)).map((f) => (
							<li key={f.uid}>
								<FindingKey severity={f.severity} />
								<div>
									<p>
										<Markdown text={f.title} inline />
									</p>
									<p className="step-note">
										{by[f.droppedBy ?? 'reviewer']}: <Markdown text={f.dropReason ?? ''} inline />
									</p>
									<button type="button" className="more" onClick={() => action.run(async () => onChange(await api.post(`/api/reviews/${review.id}/findings/${f.uid}/restore`)))}>
										Put back
									</button>
								</div>
							</li>
						))}
					</ul>
					{dropped.length > 5 && (
						<button type="button" className="more" onClick={() => setShowAll(!showAll)}>
							{showAll ? 'Show fewer' : `Show all ${dropped.length}`}
						</button>
					)}
				</section>
			)}
			{review.steps.length > 0 && (
				<section>
					<h3>Steps</h3>
					<ol className="steps">
						{review.steps.map((s) => (
							<Step key={s.id} step={s} />
						))}
					</ol>
				</section>
			)}
		</aside>
	)
}
