import { useEffect, useState } from 'react'
import type { SubmitPlan } from '../engine/delivery.ts'
import { api } from './api.ts'
import type { ReviewView } from './api.ts'
import { Banner, Copy, Dialog, useAction } from './ui.tsx'

/** What to do in the portal once the review is pushed. */
export function PortalSteps({ review, plan, onChange }: { review: ReviewView; plan: Pick<SubmitPlan, 'approved' | 'portalUrl' | 'portalMessage'>; onChange: (r: ReviewView) => void }) {
	const check = useAction()
	return (
		<div className="portal-steps">
			<ol>
				<li>
					<a className="button" href={plan.portalUrl} target="_blank" rel="noopener noreferrer">
						Open the portal
					</a>
					<span>
						In the row for <b>{review.tag}</b>, click <b>{plan.approved ? 'Approve' : 'Request changes'}</b>.
					</span>
				</li>
				<li>
					{plan.portalMessage ? (
						<>
							<Copy text={plan.portalMessage} label="Copy the message" />
							<span>Paste it and send.</span>
							<pre className="message">{plan.portalMessage}</pre>
						</>
					) : (
						<span>No message is needed.</span>
					)}
				</li>
			</ol>
			<p className="panel-hint">
				This page notices within a minute when you're done.{' '}
				<button type="button" className="more" disabled={check.busy} onClick={() => check.run(async () => onChange(await api.post(`/api/reviews/${review.id}/portal`)))}>
					{check.busy ? 'Looking…' : 'Look now'}
				</button>
			</p>
			{check.error && <Banner kind="bad">{check.error}</Banner>}
		</div>
	)
}

export function SubmitDialog({ review, onClose, onChange }: { review: ReviewView; onClose: () => void; onChange: (r: ReviewView) => void }) {
	const [plan, setPlan] = useState<SubmitPlan>()
	const [error, setError] = useState<string>()
	const submit = useAction()
	const pushed = !!review.delivery?.pushedAt
	useEffect(() => {
		api.get<SubmitPlan>(`/api/reviews/${review.id}/submit`).then(setPlan, (e: Error) => setError(e.message))
	}, [review.id])
	const blocked = plan?.checks.some((c) => !c.ok && c.stops)
	return (
		<Dialog title={pushed ? 'Finish in the portal' : `Submit ${review.module} ${review.tag}`} onClose={onClose}>
			{error && <Banner kind="bad">{error}</Banner>}
			{!plan && !error && <p>Checking…</p>}
			{plan && !pushed && (
				<>
					<p className={`verdict ${plan.approved ? 'good' : 'bad'}`}>{plan.approved ? 'Approved' : 'Changes required'}</p>
					<ul className="checks">
						{plan.checks.map((c) => (
							<li key={c.text} className={c.ok ? 'ok' : c.stops ? 'stops' : 'warns'}>
								{c.text}
							</li>
						))}
					</ul>
					<p className="panel-hint">This commits the review and its tracker row, and pushes them to GitHub, where everyone can read them:</p>
					<pre className="message">{plan.commitMessage}</pre>
					{submit.error && <Banner kind="bad">{submit.error}</Banner>}
					{review.delivery?.pushError && <Banner kind="bad">{review.delivery.pushError}</Banner>}
					<div className="dialog-actions">
						<button type="button" onClick={onClose}>
							Not yet
						</button>
						<button type="button" className="primary" disabled={blocked || submit.busy} onClick={() => submit.run(async () => onChange(await api.post(`/api/reviews/${review.id}/submit`)))}>
							{submit.busy ? 'Pushing…' : 'Commit and push'}
						</button>
					</div>
				</>
			)}
			{plan && pushed && <PortalSteps review={review} plan={plan} onChange={onChange} />}
		</Dialog>
	)
}
