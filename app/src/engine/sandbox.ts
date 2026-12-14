// Building a module runs its code. These limits keep it away from the reviewer's own things.
import { mkdirSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const PASS_ON = /^(PATH|LANG|LC_\w+|TERM|TZ|TMPDIR|TEMP|TMP|SHELL|SystemRoot|ComSpec|PATHEXT|NUMBER_OF_PROCESSORS|HTTPS?_PROXY|NO_PROXY|NODE_EXTRA_CA_CERTS|https?_proxy|no_proxy)$/

/** No tokens, no agent sockets, and a home folder of its own, so ~/.ssh or ~/.npmrc aren't there. */
export function buildEnv(home: string, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
	mkdirSync(home, { recursive: true })
	const kept = Object.fromEntries(Object.entries(env).filter(([key]) => PASS_ON.test(key)))
	return { ...kept, HOME: home, USERPROFILE: home, CI: '1', COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' }
}

const quote = (path: string) => `"${path.replace(/["\\]/g, '\\$&')}"`

/**
 * macOS: the build can write only to the module, its own home and temporary folders. It can't read
 * the reviewer's home except for programs, and can't ask the keychain for passwords.
 */
export function sandboxProfile(moduleDir: string, home: string, realHome = homedir(), toolDirs: string[] = []): string {
	const real = (p: string) => {
		try {
			return realpathSync(p)
		} catch {
			return p
		}
	}
	const own = [moduleDir, home].map(real).map((p) => `(subpath ${quote(p)})`).join(' ')
	const tools = toolDirs.map(real).map((p) => `(subpath ${quote(p)})`).join(' ')
	return `(version 1)
(allow default)
(deny file-read-data (subpath ${quote(real(realHome))}))
(allow file-read-data ${own} ${tools})
(deny file-write* (subpath "/"))
(allow file-write* ${own} (subpath "/private/tmp") (subpath "/private/var/folders") (subpath "/dev"))
(deny process-exec (literal "/usr/bin/security") (literal "/usr/bin/osascript"))
(deny mach-lookup (global-name "com.apple.SecurityServer") (global-name "com.apple.securityd"))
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

export function sandboxed(command: string, args: string[], moduleDir: string, home: string): [string, string[]] {
	if (process.platform !== 'darwin') return [command, args]
	return ['/usr/bin/sandbox-exec', ['-p', sandboxProfile(moduleDir, home, homedir(), toolFolders()), command, ...args]]
}
