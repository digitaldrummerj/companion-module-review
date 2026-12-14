import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export interface Paths {
	root: string
	reviews: string
	tracker: string
	/** The app's own clones. Nothing is ever built in them, unlike in companion-modules-reviewing/. */
	modules: string
	templates: string
	rules: string
	/** Drafts, run logs and settings of this reviewer. Not in git. */
	data: string
	scripts: string
}

/** The repo this app belongs to, or COMPANION_REVIEW_ROOT. */
export function findPaths(env: NodeJS.ProcessEnv = process.env): Paths {
	const appRoot = dirname(dirname(import.meta.dirname))
	const root = env.COMPANION_REVIEW_ROOT ? resolve(env.COMPANION_REVIEW_ROOT) : dirname(appRoot)
	if (!existsSync(join(root, 'reviews'))) throw new Error(`No reviews folder in ${root}. Start the app from a companion-module-review checkout, or set COMPANION_REVIEW_ROOT.`)
	const rules = join(root, 'rules')
	return {
		root,
		reviews: join(root, 'reviews'),
		tracker: join(root, 'reviews', 'TRACKER.md'),
		modules: join(root, '.review-data', 'modules'),
		templates: env.COMPANION_TEMPLATES_DIR ? resolve(env.COMPANION_TEMPLATES_DIR) : join(root, 'companion-module-templates'),
		rules: existsSync(rules) ? rules : join(dirname(appRoot), 'rules'),
		data: join(root, '.review-data'),
		scripts: join(appRoot, 'scripts', 'pwsh'),
	}
}

/** Module names come from the portal and end up in paths and commands. */
export function assertModuleName(name: string): string {
	if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name)) throw new Error(`Not a module name: ${name}`)
	return name
}

export function assertTag(tag: string): string {
	if (!/^[a-z0-9][a-z0-9._+-]*$/i.test(tag) || tag.includes('..')) throw new Error(`Not a version: ${tag}`)
	return tag
}
