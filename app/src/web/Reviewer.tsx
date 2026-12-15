import type { ModuleGroup } from '../shared/types.ts'
import { api } from './api.ts'
import { Banner, useAction } from './ui.tsx'

/** Who reviews the module in the portal, or a button that makes it you. */
export function Reviewer({ group, user }: { group: ModuleGroup; user: string | null | undefined }) {
	const assign = useAction()
	if (assign.busy || group.assigning) return <span role="status">Assigning you. Claude does it in your browser, in about half a minute.</span>
	if (group.reviewer) return <span>{reviewerName(group.reviewer, user)}</span>
	return (
		<>
			<button type="button" onClick={() => assign.run(() => api.post('/api/assign', { module: group.module }))}>
				Assign yourself in the portal
			</button>
			{assign.error && <Banner kind="bad">You weren't assigned: {assign.error}</Banner>}
		</>
	)
}

export const reviewerName = (reviewer: string | null | undefined, user: string | null | undefined): string =>
	reviewer === undefined ? '' : reviewer === null ? 'Nobody' : reviewer.toLowerCase() === user?.toLowerCase() ? 'You' : reviewer
