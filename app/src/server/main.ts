import { spawn } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { findPaths } from '../engine/workspace.ts'
import { addApi } from './api.ts'
import { App } from './http.ts'

const { values } = parseArgs({ options: { port: { type: 'string', default: '4700' }, network: { type: 'boolean', default: false }, 'no-open': { type: 'boolean', default: false } } })
const port = Number(values.port)
/** Other devices can connect too, not only this computer. */
const network = values.network
if (!Number.isInteger(port) || port < 1 || port > 65535) {
	console.error(`Not a port: ${values.port}`)
	process.exit(2)
}
const paths = findPaths()

const address = (host: string) => `http://${host}:${port}/`
const url = address('127.0.0.1')
const app = new App(join(dirname(dirname(import.meta.dirname)), 'dist', 'web'))

const showAddresses = (title: string) => {
	console.log(`${title}: ${url}`)
	if (!network) return
	const others = Object.values(networkInterfaces()).flatMap((list) => (list ?? []).filter((a) => a.family === 'IPv4' && !a.internal))
	for (const a of others) console.log(`On the network: ${address(a.address)}`)
}

const openPage = () => {
	if (values['no-open']) return
	const [command, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url.replace(/&/g, '^&')]] : ['xdg-open', [url]]
	spawn(command as string, args as string[], { stdio: 'ignore', detached: true })
		.on('error', () => {})
		.unref()
}

/**
 * What answers on the port now. A failed start can't tell: macOS lets a server for the whole network
 * start next to one for this computer, on the same port, and both would write the same reviews.
 */
async function whoIsThere(): Promise<'nobody' | 'this app' | 'this app, on the network' | 'another program'> {
	try {
		const response = await fetch(`http://127.0.0.1:${port}/api/hello`, { signal: AbortSignal.timeout(3000) })
		const { app: name, network: open } = (await response.json()) as { app?: string; network?: boolean }
		if (name !== 'review-desk') return 'another program'
		return open ? 'this app, on the network' : 'this app'
	} catch (e) {
		return ((e as Error).cause as NodeJS.ErrnoException | undefined)?.code === 'ECONNREFUSED' ? 'nobody' : 'another program'
	}
}

/** The port is taken: says by what, and ends. */
function leave(there: Awaited<ReturnType<typeof whoIsThere>>): never {
	if (there === 'another program' || there === 'nobody') {
		console.error(`Another program uses port ${port}. Start the app on another one: npm ${network ? 'run start:network' : 'start'} -- --port 4710`)
		process.exit(1)
	}
	if (network && there === 'this app') {
		console.error('The app is already running, but only for this computer. Press Ctrl+C where it runs, then start this again. Your edits are saved.')
		process.exit(1)
	}
	showAddresses(there === 'this app' ? 'The app is already running' : 'The app is already running, also for other devices')
	openPage()
	process.exit(0)
}

// Take the port before touching any saved review: a second copy of the app must not change them.
const there = await whoIsThere()
if (there !== 'nobody') leave(there)
const server = await app.listen(port, network).catch(async (e: NodeJS.ErrnoException) => {
	if (e.code !== 'EADDRINUSE') throw e
	return leave(await whoIsThere())
})
const api = addApi(app, paths, { port })
showAddresses('Review desk')
console.log(`Reviews: ${paths.reviews}\nPress Ctrl+C to stop. Your edits are saved; a running review can be resumed.`)
openPage()

let closing = false
const close = () => {
	if (closing) process.exit(1)
	closing = true
	api.stop()
	app.closeEvents()
	server.close()
	// Gives running programs a moment to end.
	setTimeout(() => process.exit(0), 500)
}
process.on('SIGINT', close)
process.on('SIGTERM', close)
