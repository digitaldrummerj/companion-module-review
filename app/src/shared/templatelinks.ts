// Links from a finding to the template files it is about, at the commit the review compared against.
// The review file and the page both use this, so a link can't be missing in one of them.
import { BUILD_CHECKS } from './types.ts'
import type { Finding, ModuleFacts, TemplateSource } from './types.ts'

export interface TemplateLink {
	/** A file of the template; none for the whole template. */
	file?: string
	url: string
	/** e.g. companion-module-template-ts */
	repo: string
	/** Short commit id. */
	commit: string
}

type About = Pick<Finding, 'ruleId' | 'title' | 'locations' | 'whatGoesWrong' | 'whyItHappens' | 'howToFix' | 'source'>

/** Script results that don't come from comparing with the template. */
const NOT_FROM_THE_TEMPLATE = [...BUILD_CHECKS, 'API-AMBIGUOUS']
const MENTIONS_TEMPLATE = /\bthe template(?:'s)?\b/i
const IN_BACKTICKS = /`([^`\s]+)`/g

const asPath = (s: string) => s.replace(/^\.\//, '').replace(/:\d+(?:-\d+)?$/, '')

function link(source: TemplateSource, file?: string): TemplateLink {
	return {
		file,
		url: file ? `${source.repo}/blob/${source.commit}/${file.split('/').map(encodeURIComponent).join('/')}` : `${source.repo}/tree/${source.commit}`,
		repo: source.repo.split('/').pop()!,
		commit: source.commit.slice(0, 7),
	}
}

/**
 * The template files a finding sends the maintainer to. A finding that compares with the template
 * links its own files, or else the files it names; any other finding only the files it names, and
 * only when it mentions the template. When none of them is in the template, the link goes to the
 * whole template.
 */
export function templateLinks(f: About, facts: ModuleFacts | null | undefined): TemplateLink[] {
	const main = facts?.template?.source
	if (!main) return []
	const text = [f.title, f.whatGoesWrong, f.whyItHappens, f.howToFix].join('\n')
	const compared = (f.source.kind === 'script' && !NOT_FROM_THE_TEMPLATE.includes(f.source.detail ?? '')) || f.ruleId.startsWith('template/')
	if (!compared && !MENTIONS_TEMPLATE.test(text)) return []

	// .yarnrc.yml of a pinned template is old: the review compared with the main template's.
	const yarnrc = facts.yarnrcTemplate ? facts.yarnrcTemplate.source : main
	let unknown = false
	const linksFor = (files: string[]) => {
		const links = new Map<string, TemplateLink>()
		for (const file of files.map(asPath)) {
			const source = file === '.yarnrc.yml' ? yarnrc : main
			unknown ||= !source
			if (source?.files.includes(file) && !links.has(file)) links.set(file, link(source, file))
		}
		return [...links.values()]
	}
	const own = compared ? linksFor(f.locations.map((l) => l.file)) : []
	const links = own.length > 0 ? own : linksFor([...text.matchAll(IN_BACKTICKS)].map((m) => m[1]!))
	if (links.length > 0) return links
	return unknown ? [] : [link(main)]
}

/** "[`package.json`](…) in `companion-module-template-js` at `9e222b4`", or one link to the whole template. */
export function describeTemplateLinks(links: TemplateLink[]): string {
	const groups = Object.values(Object.groupBy(links, (l) => `${l.repo}@${l.commit}`)) as TemplateLink[][]
	return groups
		.map((g) => {
			const at = `\`${g[0]!.repo}\` at \`${g[0]!.commit}\``
			const files = g.filter((l) => l.file)
			return files.length === 0 ? `[${at}](${g[0]!.url})` : `${files.map((l) => `[\`${l.file}\`](${l.url})`).join(', ')} in ${at}`
		})
		.join('; ')
}
