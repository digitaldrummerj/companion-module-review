import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { findPaths } from '../engine/workspace.ts'
import { addApi } from './api.ts'
import { App, answerTo } from './http.ts'

const { values } = parseArgs({ options: { port: { type: 'string', default: '4700' }, 'no-open': { type: 'boolean', default: false } } })
const port = Number(values.port)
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
const url = `http://127.0.0.1:${port}/#key=${key}`
const app = new App(join(dirname(dirname(import.meta.dirname)), 'dist', 'web'), key)

const openPage = () => {
	if (values['no-open']) return
	const [command, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url.replace(/&/g, '^&')]] : ['xdg-open', [url]]
	spawn(command as string, args as string[], { stdio: 'ignore', detached: true })
		.on('error', () => {})
		.unref()
}

// Take the port before touching any saved review: a second copy of the app must not change them.
const server = await app.listen(port).catch(async (e: NodeJS.ErrnoException) => {
	if (e.code !== 'EADDRINUSE') throw e
	// The address has the key in it, so it's only shown when this app answers.
	const challenge = randomBytes(16).toString('hex')
	const same = await fetch(`http://127.0.0.1:${port}/api/hello?challenge=${challenge}`, { signal: AbortSignal.timeout(3000) })
		.then((r) => r.json() as Promise<{ answer?: string }>)
		.then((r) => r.answer === answerTo(challenge, key, port))
		.catch(() => false)
	if (!same) {
		console.error(`Another program uses port ${port}. Start the app on another one: npm start -- --port 4710`)
		process.exit(1)
	}
	console.log(`The app is already running: ${url}`)
	openPage()
	process.exit(0)
})
const api = addApi(app, paths, { port })
console.log(`Review desk: ${url}\nReviews:     ${paths.reviews}\nPress Ctrl+C to stop. Your edits are saved; a running review can be resumed.`)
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
