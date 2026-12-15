// A small web server for one person on one computer.
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'

export class HttpError extends Error {
	readonly status: number
	constructor(status: number, message: string) {
		super(message)
		this.status = status
	}
}

export interface Request {
	params: Record<string, string>
	query: URLSearchParams
	body: Record<string, unknown>
}

type Handler = (request: Request) => unknown
/** For a handler that has nothing to say. */
export const NO_ANSWER = Symbol('no answer')
interface Route {
	method: string
	pattern: RegExp
	names: string[]
	handler: Handler
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml' }

export class App {
	private readonly routes: Route[] = []
	private readonly listeners = new Set<ServerResponse>()
	private readonly webDir: string
	private network = false

	constructor(webDir: string) {
		this.webDir = webDir
	}

	/** path like "/api/reviews/:id". */
	on(method: 'GET' | 'POST' | 'PATCH' | 'PUT', path: string, handler: Handler): void {
		const names: string[] = []
		const pattern = new RegExp(`^${path.replace(/:(\w+)/g, (_m, n: string) => (names.push(n), '([^/]+)'))}$`)
		this.routes.push({ method, pattern, names, handler })
	}

	/** Tells every open page that something changed. */
	send(event: object): void {
		for (const r of this.listeners) r.write(`data: ${JSON.stringify(event)}\n\n`)
	}

	/** network: other devices can connect too, not only this computer. */
	listen(port: number, network = false): Promise<Server> {
		this.network = network
		const server = createServer((req, res) => void this.handle(req, res, port))
		const beat = setInterval(() => {
			for (const r of this.listeners) r.write(': still here\n\n')
		}, 25_000)
		server.on('close', () => clearInterval(beat))
		return new Promise((resolve, reject) => {
			server.once('error', reject)
			server.listen(port, network ? '0.0.0.0' : '127.0.0.1', () => resolve(server))
		})
	}

	private async handle(req: IncomingMessage, res: ServerResponse, port: number): Promise<void> {
		try {
			const host = req.headers.host ?? ''
			// Another website in the same browser must not be able to use this server.
			if (!this.network && host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) throw new HttpError(403, 'Open the app at http://127.0.0.1')
			const origin = req.headers.origin
			if (origin && origin !== `http://${host}`) throw new HttpError(403, 'Requests from other websites are not allowed')
			const url = new URL(req.url ?? '/', `http://${req.headers.host}`)
			if (!url.pathname.startsWith('/api/')) return this.file(url.pathname, res)
			// Lets `npm start` find out whether the program on this port is really this app.
			if (url.pathname === '/api/hello') return json(res, 200, { app: 'review-desk', network: this.network })
			if (url.pathname === '/api/events') return this.events(req, res)

			for (const route of this.routes) {
				const m = route.method === req.method && route.pattern.exec(url.pathname)
				if (!m) continue
				const params = Object.fromEntries(route.names.map((n, i) => [n, decodeURIComponent(m[i + 1]!)]))
				const result = await route.handler({ params, query: url.searchParams, body: req.method === 'GET' ? {} : await readBody(req) })
				if (result === NO_ANSWER) return void res.writeHead(202).end()
				return json(res, 200, result ?? {})
			}
			if (this.routes.some((r) => r.pattern.test(url.pathname))) throw new HttpError(405, 'Not possible here')
			throw new HttpError(404, 'Not found')
		} catch (e) {
			if (res.headersSent) res.end()
			else json(res, e instanceof HttpError ? e.status : 400, { error: (e as Error).message })
		}
	}

	private events(req: IncomingMessage, res: ServerResponse): void {
		res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' })
		res.write(': hello\n\n')
		this.listeners.add(res)
		req.on('close', () => this.listeners.delete(res))
	}

	private file(path: string, res: ServerResponse): void {
		const wanted = normalize(join(this.webDir, decodeURIComponent(path)))
		const inside = wanted.startsWith(this.webDir + sep) && existsSync(wanted) && statSync(wanted).isFile()
		const file = inside ? wanted : join(this.webDir, 'index.html')
		if (!existsSync(file)) throw new HttpError(500, 'The page is not built yet. Run `npm start`.')
		res.writeHead(200, {
			'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
			'Cache-Control': file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-store',
			// Findings quote code from modules. Even if something slipped through, it can't run or call out.
			'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
			'X-Content-Type-Options': 'nosniff',
			'Referrer-Policy': 'no-referrer',
		})
		createReadStream(file).pipe(res)
	}

	closeEvents(): void {
		for (const r of this.listeners) r.end()
	}
}

function json(res: ServerResponse, status: number, body: unknown): void {
	res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
	res.end(JSON.stringify(body))
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
	let text = ''
	for await (const chunk of req) {
		text += String(chunk)
		if (text.length > 2_000_000) throw new HttpError(413, 'Too much text')
	}
	if (!text) return {}
	const body: unknown = JSON.parse(text)
	if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new HttpError(400, 'Expected an object')
	return body as Record<string, unknown>
}
