// Reads the Bitfocus developer portal. Only reads: approving and requesting changes happen on its page.
import { join } from 'node:path'
import { sameTag } from '../shared/versions.ts'
import { run, runOk } from './command.ts'
import { readJson, writeFileSafely } from './store.ts'

const API = 'https://developer.bitfocus.io/api/v1'
export const portalPage = (module: string): string => `https://developer.bitfocus.io/modules/companion-connection/manage/${module}`

export interface QueueEntry {
	module: string
	tag: string
	submittedAt: string
	/** null: the list of published modules couldn't be read. */
	newModule: boolean | null
}

export interface Queue {
	fetchedAt: string
	entries: QueueEntry[]
}

export interface PortalVersion {
	gitTag: string
	status: string
	published: boolean
	buildLogUrl: string | null
	createdAt: string
}

let token: string | undefined
async function githubToken(): Promise<string> {
	token ??= (await runOk('gh', ['auth', 'token'])).trim()
	return token
}

async function get<T>(url: string, withToken = true): Promise<T> {
	const headers: Record<string, string> = withToken ? { Authorization: `Bearer ${await githubToken()}` } : {}
	const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) })
	if (response.status === 401 || response.status === 403) {
		token = undefined
		throw new Error('The developer portal refused your GitHub sign-in. Run `gh auth login` and try again.')
	}
	if (!response.ok) throw new Error(`The developer portal answered ${response.status} ${response.statusText}`)
	return (await response.json()) as T
}

export async function githubUser(): Promise<string | null> {
	const r = await run('gh', ['api', 'user', '--jq', '.login']).catch(() => undefined)
	return r?.code === 0 ? r.stdout.trim() : null
}

export async function fetchQueue(): Promise<Queue> {
	const pending = await get<{ versions: { moduleName: string; moduleType: string; gitTag: string; createdAt: number }[] }>(`${API}/modules-pending-review`)
	const published = await get<{ modules: { id: string }[] }>(`${API}/companion/modules/connection`, false)
		.then((r) => new Set(r.modules.map((m) => m.id.toLowerCase())))
		.catch(() => undefined)
	return {
		fetchedAt: new Date().toISOString(),
		entries: pending.versions
			.filter((v) => v.moduleType === 'companion-connection') // the portal lists every kind of module
			.sort((a, b) => a.createdAt - b.createdAt)
			.map((v) => ({
				module: v.moduleName,
				tag: v.gitTag,
				submittedAt: new Date(v.createdAt).toISOString(),
				newModule: published ? !published.has(v.moduleName.toLowerCase()) : null,
			})),
	}
}

export async function fetchVersions(module: string): Promise<PortalVersion[]> {
	const r = await get<{ versions: PortalVersion[] }>(`${API}/public/modules/companion-connection/${encodeURIComponent(module)}/versions`)
	return r.versions
}

/** A tag can be submitted more than once; the newest entry counts. */
export const newestVersion = (versions: PortalVersion[], tag: string): PortalVersion | undefined =>
	versions.filter((v) => sameTag(v.gitTag, tag)).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0]

export const lastApproved = (versions: PortalVersion[]): string | null =>
	versions.filter((v) => v.status === 'APPROVED').sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0]?.gitTag ?? null

export function buildOutcome(version: PortalVersion, gh?: { status: string; conclusion: string | null }): 'waiting' | 'published' | 'failed' | 'rejected' {
	if (version.status === 'REJECTED') return 'rejected'
	if (version.status === 'FAILED') return 'failed'
	// Checked before the run: a run can fail in a later step after it published the module.
	if (version.published) return 'published'
	if (version.status !== 'APPROVED' || gh?.status !== 'completed' || gh.conclusion === 'success') return 'waiting'
	return 'failed'
}

export async function buildRun(logUrl: string | null): Promise<{ status: string; conclusion: string | null } | undefined> {
	const id = logUrl && /^https:\/\/github\.com\/[^/]+\/[^/]+\/actions\/runs\/(\d+)/.exec(logUrl)?.[1]
	if (!id) return undefined
	const r = await run('gh', ['run', 'view', id, '-R', 'bitfocus/companion-bundled-modules', '--json', 'status,conclusion'])
	return r.code === 0 ? (JSON.parse(r.stdout) as { status: string; conclusion: string | null }) : undefined
}

const queueFile = (data: string) => join(data, 'cache', 'queue.json')
export const loadQueue = (data: string): Queue | undefined => readJson<Queue>(queueFile(data))
export const saveQueue = (data: string, queue: Queue): void => writeFileSafely(queueFile(data), JSON.stringify(queue, null, '\t'))
