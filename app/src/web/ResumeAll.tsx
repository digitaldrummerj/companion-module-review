import type { ModuleGroup, Thread } from '../shared/types.ts'
import { api } from './api.ts'
import { useAction } from './ui.tsx'

/** Reviews that can go on. */
export const pausedIn = (groups: ModuleGroup[] | undefined): Thread[] => (groups ?? []).flatMap((g) => g.threads).filter((t) => t.state === 'stopped' || t.state === 'failed')

/** What happened to them, in one line. */
export function whyPaused(paused: Thread[]): string {
	const count = (is: (t: Thread) => boolean | undefined) => paused.filter(is).length
	const old = count((t) => t.oldTemplate)
	const notAssigned = count((t) => t.notAssigned)
	const stopped = count((t) => t.state === 'stopped')
	const failed = paused.length - old - notAssigned - stopped
	const reviews = (n: number) => `${n} ${n === 1 ? 'review' : 'reviews'}`
	return [
		old > 0 && `${reviews(old)} failed because the module templates were out of date.`,
		notAssigned > 0 && `${reviews(notAssigned)} didn't start, because you couldn't be made the reviewer.`,
		failed > 0 && `${reviews(failed)} failed.`,
		stopped > 0 && `${reviews(stopped)} stopped.`,
	]
		.filter(Boolean)
		.join(' ')
}

/** Goes on with all of them. After old templates that only works with new ones, so then it updates those first. */
export function ResumeAll({ paused }: { paused: Thread[] }) {
	const action = useAction()
	const update = paused.some((t) => t.oldTemplate)
	return (
		<>
			<button type="button" disabled={action.busy} onClick={() => action.run(() => (update ? api.post('/api/templates/update', { resume: true }) : api.post('/api/resume-all')))}>
				{!update ? 'Resume all' : action.busy ? 'Updating the templates…' : 'Update templates and resume all'}
			</button>
			{action.error && (
				<p className="resume-problem" role="alert">
					{action.error}
				</p>
			)}
		</>
	)
}
