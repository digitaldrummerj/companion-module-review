// Building a module runs its code. These limits keep it away from the reviewer's own things.
import { mkdirSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const PASS_ON = /^(PATH|LANG|LC_\w+|TERM|TZ|SHELL|SystemRoot|ComSpec|PATHEXT|NUMBER_OF_PROCESSORS|HTTPS?_PROXY|NO_PROXY|NODE_EXTRA_CA_CERTS|https?_proxy|no_proxy)$/

/** No tokens, no agent sockets, and home and temporary folders of its own, so ~/.ssh or ~/.npmrc aren't there. */
export function buildEnv(home: string, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
	const temp = join(home, 'tmp')
	mkdirSync(temp, { recursive: true })
	const kept = Object.fromEntries(Object.entries(env).filter(([key]) => PASS_ON.test(key)))
	return { ...kept, HOME: home, USERPROFILE: home, TMPDIR: temp, TEMP: temp, TMP: temp, CI: '1', COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' }
}

const quote = (path: string) => `"${path.replace(/["\\]/g, '\\$&')}"`
const real = (path: string) => {
	try {
		return realpathSync(path)
	} catch {
		return path
	}
}

/**
 * macOS: the build can write only to its own folder. It can't read the reviewer's home except for
 * programs, ask the keychain for passwords, start other apps, or reach this app's server.
 *
 * buildDir must be a real path, worked out before any of the module's code ran: it could otherwise
 * put a link in its place and open up another folder for the next step.
 */
export function sandboxProfile(buildDir: string, realHome = homedir(), toolDirs: string[] = [], appPort?: number): string {
	const own = `(subpath ${quote(buildDir)})`
	const fixed = [buildDir, join(buildDir, 'module'), join(buildDir, 'home')].map((d) => `(literal ${quote(d)})`).join(' ')
	const tools = toolDirs.map((d) => `(subpath ${quote(real(d))})`).join(' ')
	return `(version 1)
(allow default)
(deny file-read-data (subpath ${quote(real(realHome))}))
(allow file-read-data ${own} ${tools})
(deny file-write* (subpath "/"))
(allow file-write* ${own} (subpath "/dev"))
(deny file-write-unlink ${fixed})
(deny file-link (subpath "/"))
(allow file-link ${own})
(deny process-exec (literal "/usr/bin/security") (literal "/usr/bin/osascript") (literal "/usr/bin/open") (literal "/bin/launchctl") (literal "/usr/bin/at") (literal "/usr/bin/crontab"))
(deny appleevent-send)
(deny lsopen)
(deny mach-lookup
	(global-name "com.apple.SecurityServer")
	(global-name "com.apple.securityd")
	(global-name "com.apple.securityd.xpc")
	(global-name "com.apple.coreservices.launchservicesd")
	(global-name "com.apple.coreservices.appleevents")
	(global-name "com.apple.coreservices.quarantine-resolver")
	(global-name "com.apple.lsd.open")
	(global-name "com.apple.pasteboard.1"))
(deny network-outbound (remote unix-socket))
(allow network-outbound (literal "/private/var/run/mDNSResponder"))
${appPort ? `(deny network-outbound (remote ip "localhost:${appPort}"))\n(deny network-bind (local ip "*:${appPort}"))` : ''}
`
}

/** Folders on the PATH inside the reviewer's home, e.g. a Node version manager. Only those that hold programs. */
export function toolFolders(env: NodeJS.ProcessEnv = process.env, realHome = homedir()): string[] {
	return (env.PATH ?? '')
		.split(':')
		.filter((d) => d.startsWith(`${realHome}/`) && /\/bin\/?$/.test(d))
		.map((d) => d.replace(/\/bin\/?$/, ''))
		.filter((d) => d !== realHome && d !== join(realHome, '.local') && d.split('/').length > realHome.split('/').length + 1)
}

export function sandboxed(command: string, args: string[], buildDir: string, appPort?: number): [string, string[]] {
	if (process.platform !== 'darwin') return [command, args]
	return ['/usr/bin/sandbox-exec', ['-p', sandboxProfile(buildDir, homedir(), toolFolders(), appPort), command, ...args]]
}
