import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { findPaths } from '../engine/workspace.ts'
import { addApi } from './api.ts'
import { App, answerTo } from './http.ts'
import { isTailscale, ownAddresses, ownNames, tailscaleName } from './network.ts'

const { values } = parseArgs({ options: { port: { type: 'string', default: '4700' }, network: { type: 'boolean', default: false }, 'no-open': { type: 'boolean', default: false } } })
const port = Number(values.port)
/** Other devices can connect too, not only this computer. */
const network = values.network
if (!Number.isInteger(port) || port < 1 || port > 65535) {
	console.error(`Not a port: ${values.port}`)
	process.exit(2)
}
const paths = findPaths()

/** Kept between starts, so a page that is still open goes on working. */
function pageKey(): string {
	const file = join(paths.data, 'key')
	if (existsSync(file)) return readFileSync(file, 'utf8').trim()
	const key = randomBytes(24).toString('base64url')
	mkdirSync(paths.data, { recursive: true })
	writeFileSync(file, key, { mode: 0o600 })
	return key
}
const key = pageKey()
// After the #, so it's never sent anywhere.
const address = (host: string) => `http://${host}:${port}/#key=${key}`
const url = address('127.0.0.1')
const tailscale = network ? await tailscaleName() : undefined
const app = new App(join(dirname(dirname(import.meta.dirname)), 'dist', 'web'), key)

const showAddresses = (title: string) => {
	console.log(`${title}: ${url}`)
	if (!network) return
	const own = ownAddresses()
	const lines = [...(tailscale ? [['Tailscale', tailscale]] : []), ...own.filter(isTailscale).map((a) => ['Tailscale', a]), ...own.filter((a) => !isTailscale(a)).map((a) => ['Local network', a])]
	console.log('\nOn other devices. Whoever has one of these addresses can use the app as you, so keep them to yourself:')
	for (const [where, host] of lines) console.log(`  ${where!.padEnd(14)} ${address(host!)}`)
	console.log('Tailscale encrypts what is sent. The local network does not.\n')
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
	// The address has the key in it, so it's only shown when this app answers.
	const challenge = randomBytes(16).toString('hex')
	try {
		const response = await fetch(`http://127.0.0.1:${port}/api/hello?challenge=${challenge}`, { signal: AbortSignal.timeout(3000) })
		const { answer, network: open } = (await response.json()) as { answer?: string; network?: boolean }
		if (answer !== answerTo(challenge, key, port)) return 'another program'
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
const server = await app.listen(port, network ? ownNames(tailscale) : undefined).catch(async (e: NodeJS.ErrnoException) => {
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
