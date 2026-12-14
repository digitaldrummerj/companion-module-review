import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { linkSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { keepPlainFiles } from '../src/engine/checks.ts'
import { buildEnv, sandboxProfile, toolFolders } from '../src/engine/sandbox.ts'

test('a build gets no tokens and a home folder of its own', () => {
	const home = mkdtempSync(join(tmpdir(), 'home-'))
	const env = buildEnv(home, { PATH: '/bin', GITHUB_TOKEN: 'x', NPM_TOKEN: 'x', SSH_AUTH_SOCK: '/s', AWS_SECRET_ACCESS_KEY: 'x', ANTHROPIC_API_KEY: 'x', HOME: '/Users/me', LC_ALL: 'C' })
	assert.deepEqual(Object.keys(env).sort(), ['CI', 'COREPACK_ENABLE_DOWNLOAD_PROMPT', 'HOME', 'LC_ALL', 'PATH', 'TEMP', 'TMP', 'TMPDIR', 'USERPROFILE'])
	assert.equal(env.HOME, home)
	rmSync(home, { recursive: true })
})

test('only program folders inside the home are opened up', () => {
	const path = '/usr/bin:/Users/me/.nvm/versions/node/v22/bin:/Users/me/bin:/Users/me/.local/bin:/Users/me/.ssh'
	assert.deepEqual(toolFolders({ PATH: path }, '/Users/me'), ['/Users/me/.nvm/versions/node/v22'])
})

test('on macOS the sandbox blocks private files, writing elsewhere, the keychain, other apps and this app', { skip: process.platform !== 'darwin' }, async () => {
	const base = realpathSync(mkdtempSync(join(homedir(), '.review-app-test-')))
	const server = createServer((_q, r) => r.end('reached'))
	const other = createServer((_q, r) => r.end('reached'))
	const listen = (s: typeof server) => new Promise<number>((done) => s.listen(0, '127.0.0.1', () => done((s.address() as AddressInfo).port)))
	const [port, otherPort] = [await listen(server), await listen(other)]
	try {
		const [me, build] = ['me', 'me/work/build'].map((d) => join(base, d)) as [string, string]
		mkdirSync(build, { recursive: true })
		writeFileSync(join(me, 'secret'), 'private')
		writeFileSync(join(build, 'own'), 'fine')
		const profile = sandboxProfile(build, me, [], port)
		const sh = async (script: string) => (await promisify(execFile)('/usr/bin/sandbox-exec', ['-p', profile, '/bin/sh', '-c', script])).stdout
		assert.equal(await sh(`cat '${build}/own'`), 'fine')
		await sh(`echo x > '${build}/out'`)
		await assert.rejects(sh(`cat '${me}/secret'`), /Operation not permitted/)
		await assert.rejects(sh(`ln '${me}/secret' '${build}/hard'`), /Operation not permitted/)
		await sh(`ln '${build}/own' '${build}/second'`)
		await assert.rejects(sh(`echo x > '${me}/new'`), /Operation not permitted/)
		mkdirSync(join(build, 'module'))
		await assert.rejects(sh(`mv '${build}/module' '${build}/x'`), /Operation not permitted/)
		await assert.rejects(sh(`mv '${build}' '${me}/work/x'`), /Operation not permitted/)
		await assert.rejects(sh('echo x > /private/tmp/review-app-sandbox-test'), /Operation not permitted/)
		await assert.rejects(sh('/usr/bin/security list-keychains'))
		await assert.rejects(sh('/usr/bin/open -a Calculator'))
		await assert.rejects(sh(`curl -s -m 3 http://127.0.0.1:${port}/`), 'this app')
		await assert.rejects(sh(`curl -s -m 3 'http://[::1]:${port}/' || curl -s -m 3 http://localhost:${port}/`), 'this app by name')
		assert.equal(await sh(`curl -s -m 3 http://127.0.0.1:${otherPort}/`), 'reached', "a module's own test server works")
	} finally {
		server.close()
		other.close()
		rmSync(base, { recursive: true, force: true })
	}
})

test('the copy for Claude keeps plain files only', () => {
	const dir = mkdtempSync(join(tmpdir(), 'plain-'))
	mkdirSync(join(dir, 'a'))
	writeFileSync(join(dir, 'a/file'), 'x')
	writeFileSync(join(dir, 'outside'), 'x')
	symlinkSync('/etc/hosts', join(dir, 'a/link'))
	linkSync(join(dir, 'outside'), join(dir, 'a/hard'))
	keepPlainFiles(join(dir, 'a'))
	assert.deepEqual(readdirSync(join(dir, 'a')), ['file'])
	rmSync(dir, { recursive: true })
})
