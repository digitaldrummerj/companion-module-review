import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { findPaths } from '../engine/workspace.ts'
import { addApi } from './api.ts'
import { App } from './http.ts'

const { values } = parseArgs({ options: { port: { type: 'string', default: '4700' }, 'no-open': { type: 'boolean', default: false } } })
const port = Number(values.port)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
	console.error(`Not a port: ${values.port}`)
	process.exit(2)
}
const url = `http://127.0.0.1:${port}`
const paths = findPaths()
const app = new App(join(dirname(dirname(import.meta.dirname)), 'dist', 'web'))

const openPage = () => {
	if (values['no-open']) return
	const [command, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]]
	spawn(command as string, args as string[], { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
}

// Take the port before touching any saved review: a second copy of the app must not change them.
const server = await app.listen(port).catch((e: NodeJS.ErrnoException) => {
	if (e.code !== 'EADDRINUSE') throw e
	console.log(`The app is already running, or another program uses port ${port}. Open ${url}, or start with --port 4710.`)
	openPage()
	process.exit(1)
})
const api = addApi(app, paths)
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
