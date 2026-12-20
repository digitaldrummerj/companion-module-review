// Where the template clones live on GitHub, so findings can link the exact files a review compared against.
import { existsSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import type { ModuleFacts, Review, TemplateSource } from '../shared/types.ts'
import { git } from './command.ts'
import type { ReviewStore } from './store.ts'

const GITHUB = /^(?:https:\/\/|ssh:\/\/git@|git@)github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/

/** The GitHub address of a clone. A pinned template is cloned from the local main clone, so that one is asked next. */
export async function githubAddress(dir: string): Promise<string | undefined> {
	let at = dir
	for (let hop = 0; hop < 3; hop++) {
		const origin = (await git(at, ['remote', 'get-url', 'origin']).catch(() => '')).trim()
		const m = GITHUB.exec(origin)
		if (m) return `https://github.com/${m[1]}/${m[2]}`
		const local = origin.replace(/^file:\/\//, '')
		if (!local || /^[\w+.-]+:\/\//.test(local) || /^[\w.-]+@[\w.-]+:/.test(local)) return undefined
		at = isAbsolute(local) ? local : resolve(at, local)
		if (!existsSync(at)) return undefined
	}
	return undefined
}

/** A template clone at a commit, as it is on GitHub. A string says why that isn't known. */
export async function templateSource(dir: string, commit: string): Promise<TemplateSource | string> {
	const name = basename(dir)
	const repo = await githubAddress(dir)
	if (!repo) return `${name} has no GitHub address. Its git remote "origin" should point at github.com, directly or through the clone it was made from.`
	try {
		const full = (await git(dir, ['rev-parse', '--verify', `${commit}^{commit}`])).trim()
		const files = (await git(dir, ['ls-tree', '-r', '-z', '--name-only', full])).split('\0').filter(Boolean)
		return { repo, commit: full, files }
	} catch (e) {
		return `${name} doesn't have commit ${commit}: ${(e as Error).message.trim()}`
	}
}

type Templates = Pick<ModuleFacts, 'template' | 'yarnrcTemplate'>

/** Adds where the templates of a review live on GitHub. What can't be found comes back as warnings, and the review goes on without links. */
export async function withTemplateSources(facts: Templates): Promise<Templates & { warnings: string[] }> {
	const t = facts.template
	if (!t) return { ...facts, warnings: [] }
	const warnings: string[] = []
	const find = async (dir: string, commit: string) => {
		const s = await templateSource(dir, commit)
		if (typeof s !== 'string') return s
		warnings.push(`Findings have no links to the template: ${s}`)
		return undefined
	}
	const template = { ...t, source: await find(t.dir, t.sha) }
	const y = facts.yarnrcTemplate
	const yarnrcTemplate = y && { ...y, source: y.name === t.name && y.sha === t.sha ? template.source : await find(join(dirname(t.dir), y.name), y.sha) }
	return { template, yarnrcTemplate, warnings }
}

const sent = (r: Review) => !!(r.delivery?.commit || r.delivery?.deliveredAt || r.delivery?.settledByHand)

/** Reviews made before findings had template links get them, unless they were sent already. */
export async function addMissingTemplateSources(store: ReviewStore, written: (id: string) => void): Promise<void> {
	for (const r of store.all()) {
		if (!r.facts?.template || r.facts.template.source || sent(r) || r.runStatus === 'running' || r.runStatus === 'queued') continue
		const found = await withTemplateSources(r.facts)
		store.update(r.id, (x) => {
			x.facts = { ...x.facts!, template: found.template, yarnrcTemplate: found.yarnrcTemplate }
			x.warnings = [...new Set([...x.warnings, ...found.warnings])]
		})
		written(r.id)
	}
}
