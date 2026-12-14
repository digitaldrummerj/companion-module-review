import { useCallback, useEffect, useRef, useState } from 'react'
import type { Review } from '../shared/types.ts'

export type ReviewView = Review & { ids: Record<string, string>; approved: boolean }

// The address from `npm start` carries a key. It moves from the address into the browser's storage.
const KEY = 'review-key'
function pageKey(): string {
	const given = /^#key=([\w-]+)$/.exec(location.hash)?.[1]
	if (given) {
		localStorage.setItem(KEY, given)
		history.replaceState(null, '', location.pathname)
	}
	return localStorage.getItem(KEY) ?? ''
}
let key = pageKey()
addEventListener('hashchange', () => {
	if (!location.hash.startsWith('#key=')) return
	key = pageKey()
	location.reload()
})

export class ApiError extends Error {
	/** 0: the app isn't running. */
	readonly status: number
	constructor(status: number, message: string) {
		super(message)
		this.status = status
	}
}

async function call<T>(method: string, path: string, body?: object, keepalive = false): Promise<T> {
	let response: Response
	try {
		response = await fetch(path, { method, headers: { 'content-type': 'application/json', 'x-review-key': key }, body: body && JSON.stringify(body), keepalive })
	} catch {
		throw new ApiError(0, "The app isn't running. Start it with `npm start`.")
	}
	const data = (await response.json().catch(() => ({}))) as T & { error?: string }
	if (!response.ok) throw new ApiError(response.status, data.error ?? response.statusText)
	return data
}

export const api = {
	get: <T>(path: string) => call<T>('GET', path),
	post: <T = ReviewView>(path: string, body: object = {}) => call<T>('POST', path, body),
	patch: <T = ReviewView>(path: string, body: object, keepalive = false) => call<T>('PATCH', path, body, keepalive),
	put: <T>(path: string, body: object) => call<T>('PUT', path, body),
}

// ── Live updates ─────────────────────────────────────────────────────────────

export type LiveEvent = { type: 'review' | 'removed'; id: string } | { type: 'threads' | 'workspace' | 'rules' }
type Listener = (event: LiveEvent | { type: 'connected' }) => void

const listeners = new Set<Listener>()
let source: EventSource | undefined
let connected = true
const connectionListeners = new Set<(ok: boolean) => void>()
const setConnected = (ok: boolean) => {
	if (connected === ok) return
	connected = ok
	for (const l of connectionListeners) l(ok)
}

function connect(): void {
	source = new EventSource(`/api/events?key=${encodeURIComponent(key)}`)
	source.onopen = () => {
		setConnected(true)
		// Something may have changed while the app was closed.
		for (const l of listeners) l({ type: 'connected' })
	}
	source.onerror = () => {
		setConnected(false)
		if (source?.readyState === EventSource.CLOSED) setTimeout(connect, 2000)
	}
	source.onmessage = (m) => {
		const event = JSON.parse(m.data as string) as LiveEvent
		for (const l of listeners) l(event)
	}
}

export function useConnected(): boolean {
	const [ok, setOk] = useState(connected)
	useEffect(() => {
		connectionListeners.add(setOk)
		return () => void connectionListeners.delete(setOk)
	}, [])
	return ok
}

/** Loads something and loads it again when a matching change comes in, a few times a second at most. */
export function useLive<T>(path: string | null, matches: (e: LiveEvent) => boolean): { data: T | undefined; error: string | undefined; reload: () => void; set: (data: T) => void } {
	const [state, setState] = useState<{ path: string | null; data?: T; error?: string }>({ path })
	const latest = useRef(0)
	const match = useRef(matches)
	match.current = matches
	const reload = useCallback(() => {
		if (!path) return
		const turn = ++latest.current
		api.get<T>(path).then(
			(data) => turn === latest.current && setState({ path, data }),
			(e: Error) => turn === latest.current && setState((s) => ({ path, data: s.path === path ? s.data : undefined, error: e.message })),
		)
	}, [path])
	useEffect(() => {
		reload()
		let timer: ReturnType<typeof setTimeout> | undefined
		const listener: Listener = (e) => {
			if (e.type !== 'connected' && !match.current(e)) return
			timer ??= setTimeout(() => {
				timer = undefined
				reload()
			}, 250)
		}
		if (!source) connect()
		listeners.add(listener)
		return () => {
			clearTimeout(timer)
			listeners.delete(listener)
		}
	}, [reload])
	const set = useCallback(
		(data: T) => {
			latest.current++ // an older answer on its way must not undo this
			setState({ path, data })
		},
		[path],
	)
	const current = state.path === path ? state : { data: undefined, error: undefined }
	return { data: current.data, error: current.error, reload, set }
}
