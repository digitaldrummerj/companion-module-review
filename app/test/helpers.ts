import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { onPath } from '../src/engine/claude.ts'
import { findPaths } from '../src/engine/workspace.ts'
import type { Paths } from '../src/engine/workspace.ts'
import type { Finding, Review } from '../src/shared/types.ts'

export const repoRoot = join(import.meta.dirname, '../..')
export const templates = process.env.COMPANION_TEMPLATES_DIR ?? join(repoRoot, 'companion-module-templates')
/** The whole run needs PowerShell and the template clones. Without them those tests are skipped. */
export const canRunChecks = onPath('pwsh') && existsSync(join(templates, 'companion-module-template-ts', 'package.json'))

export const sh = (cwd: string, ...args: string[]): string =>
	execFileSync('git', ['-C', cwd, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe'],
	})

export const write = (dir: string, files: Record<string, string>): void => {
	for (const [name, text] of Object.entries(files)) {
		mkdirSync(dirname(join(dir, name)), { recursive: true })
		writeFileSync(join(dir, name), text)
	}
}

const TRACKER =
	'# Module Review Tracker\n\n| Feedback Submitted | Module | Version | Review Date | Review File |\n|:-----------------:|--------|---------|-------------|-------------|\n| ✅ | other-module | v1.0.0 | 2026-11-01 | [review](other-module/x.md) |\n'

/** A workspace of its own, so a test can never touch the real reviews. */
export function tempWorkspace(): { paths: Paths; dir: string; remove: () => void } {
	const dir = mkdtempSync(join(tmpdir(), 'review-app-'))
	write(dir, { 'reviews/TRACKER.md': TRACKER })
	cpSync(join(repoRoot, 'rules'), join(dir, 'rules'), { recursive: true })
	const paths = { ...findPaths({ COMPANION_REVIEW_ROOT: dir }), templates }
	return { paths, dir, remove: () => rmSync(dir, { recursive: true, force: true }) }
}

export const finding = (uid: string, over: Partial<Finding> = {}): Finding => ({
	uid,
	ruleId: 'lifecycle/destroy-stops-everything',
	severity: 'high',
	title: `Title ${uid}`,
	whatGoesWrong: 'a',
	whyItHappens: 'b',
	howToFix: 'c',
	confirmBy: 'd',
	locations: [],
	evidence: [],
	source: { kind: 'ai' },
	verification: 'verified',
	status: 'open',
	...over,
})
export const review = (over: Partial<Review> = {}): Review => ({
	id: 'acme-box-v1.1.0-20261210-100000',
	module: 'acme-box',
	tag: 'v1.1.0',
	previousTag: 'v1.0.0',
	newModule: false,
	scope: 'tag',
	createdAt: '2026-12-10T10:00:00.000Z',
	updatedAt: '2026-12-10T10:00:00.000Z',
	runStatus: 'finished',
	steps: [],
	warnings: [],
	findings: [finding('a'), finding('b'), finding('c', { severity: 'low' })],
	assumptions: [],
	fileName: 'review-acme-box-v1.1.0-20261210-100000.md',
	lint: [],
	...over,
})
