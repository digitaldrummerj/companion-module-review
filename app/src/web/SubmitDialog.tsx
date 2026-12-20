import { useEffect, useState } from 'react'
import type { SubmitPlan } from '../engine/delivery.ts'
import { api } from './api.ts'
import type { ReviewView } from './api.ts'
import { Banner, Copy, Dialog, useAction } from './ui.tsx'

/** What to do in the portal by hand, when Claude couldn't do it. */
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

/** Claude answering in the portal after the push, and what to do when that didn't work. */
function InThePortal({ review, plan, onChange }: { review: ReviewView; plan: SubmitPlan; onChange: (r: ReviewView) => void }) {
	const send = useAction()
	const d = review.delivery!
	const a = d.portalAction
	if (d.deliveredAt)
		return (
			<p>
				The portal shows {review.tag} as {d.portalStatus?.toLowerCase().replace(/_/g, ' ')}. The maintainer got an email.
			</p>
		)
	if (a?.state === 'running')
		return (
			<p>
				Claude is {plan.approved ? 'approving it' : 'requesting changes'} in the portal, in your browser{a.activity ? `: ${a.activity}` : '…'}
			</p>
		)
	if (a?.state === 'done') return <p>{plan.approved ? 'Approved' : 'Changes requested'} in the portal. This page shows it as sent once the portal's list says so too, within a minute.</p>
	return (
		<>
			{a?.state === 'failed' ? (
				<Banner kind="bad">
					<b>Claude couldn't finish in the portal.</b> {a.problem}
				</Banner>
			) : (
				<p>The review is pushed. Claude can {plan.approved ? 'approve it' : 'request changes'} in the portal now, in your browser.</p>
			)}
			{send.error && <Banner kind="bad">{send.error}</Banner>}
			<div className="dialog-actions">
				<button type="button" className="primary" disabled={send.busy} onClick={() => send.run(async () => onChange(await api.post(`/api/reviews/${review.id}/portal/send`)))}>
					{a?.state === 'failed' ? 'Try again' : 'Do it for me'}
				</button>
			</div>
			<details className="by-hand">
				<summary>Or do it yourself</summary>
				<PortalSteps review={review} plan={plan} onChange={onChange} />
			</details>
		</>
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
		<Dialog title={pushed ? 'In the portal' : `Submit ${review.module} ${review.tag}`} onClose={onClose}>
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
					<p className="panel-hint">
						This commits the review and its tracker row and pushes them to GitHub, where everyone can read them. Then Claude{' '}
						{plan.approved ? (plan.portalMessage ? 'approves it with this comment' : 'approves it, without a comment') : 'requests changes with this message'} in the portal, in your browser.
					</p>
					<pre className="message">{plan.commitMessage}</pre>
					{plan.portalMessage && <pre className="message">{plan.portalMessage}</pre>}
					{submit.error && <Banner kind="bad">{submit.error}</Banner>}
					{review.delivery?.pushError && <Banner kind="bad">{review.delivery.pushError}</Banner>}
					<div className="dialog-actions">
						<button type="button" onClick={onClose}>
							Not yet
						</button>
						<button type="button" className="primary" disabled={blocked || submit.busy} onClick={() => submit.run(async () => onChange(await api.post(`/api/reviews/${review.id}/submit`)))}>
							{submit.busy ? 'Pushing…' : plan.approved ? 'Submit and approve' : 'Submit and request changes'}
						</button>
					</div>
				</>
			)}
			{plan && pushed && <InThePortal review={review} plan={plan} onChange={onChange} />}
		</Dialog>
	)
}
