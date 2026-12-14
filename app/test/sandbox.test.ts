import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { buildEnv, sandboxProfile, toolFolders } from '../src/engine/sandbox.ts'

test('a build gets no tokens and a home folder of its own', () => {
	const home = mkdtempSync(join(tmpdir(), 'home-'))
	const env = buildEnv(home, { PATH: '/bin', GITHUB_TOKEN: 'x', NPM_TOKEN: 'x', SSH_AUTH_SOCK: '/s', AWS_SECRET_ACCESS_KEY: 'x', ANTHROPIC_API_KEY: 'x', HOME: '/Users/me', LC_ALL: 'C' })
	assert.deepEqual(Object.keys(env).sort(), ['CI', 'COREPACK_ENABLE_DOWNLOAD_PROMPT', 'HOME', 'LC_ALL', 'PATH', 'USERPROFILE'])
	assert.equal(env.HOME, home)
	rmSync(home, { recursive: true })
})

test('only program folders inside the home are opened up', () => {
	const path = '/usr/bin:/Users/me/.nvm/versions/node/v22/bin:/Users/me/bin:/Users/me/.local/bin:/Users/me/.ssh'
	assert.deepEqual(toolFolders({ PATH: path }, '/Users/me'), ['/Users/me/.nvm/versions/node/v22'])
})

test('on macOS the sandbox blocks private files, writing elsewhere and the keychain', { skip: process.platform !== 'darwin' }, () => {
	const base = realpathSync(mkdtempSync(join(homedir(), '.review-app-test-')))
	try {
		const [me, module, home] = ['me', 'me/work/module', 'me/work/home'].map((d) => join(base, d)) as [string, string, string]
		mkdirSync(module, { recursive: true })
		mkdirSync(home)
		writeFileSync(join(me, 'secret'), 'private')
		writeFileSync(join(module, 'own'), 'fine')
		const profile = sandboxProfile(module, home, me)
		const sh = (script: string) => execFileSync('/usr/bin/sandbox-exec', ['-p', profile, '/bin/sh', '-c', script], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
		assert.equal(sh(`cat '${module}/own'`), 'fine')
		sh(`echo x > '${module}/out' && echo x > '${home}/out'`)
		assert.throws(() => sh(`cat '${me}/secret'`), /Operation not permitted/)
		assert.throws(() => sh(`echo x > '${me}/new'`), /Operation not permitted/)
		assert.throws(() => sh('/usr/bin/security list-keychains'))
	} finally {
		rmSync(base, { recursive: true, force: true })
	}
})
