// Version ranges as used in rule files: ">=2.1", "1.x", "2.0", ">=1.12 <2", "<1.0.0".

type Parts = [number, number, number]

function parse(version: string): { parts: Parts; given: number } | null {
	const m = /^v?(\d+)(?:\.(\d+|x))?(?:\.(\d+|x))?/.exec(version.trim())
	if (!m) return null
	const given = 1 + (m[2] && m[2] !== 'x' ? 1 : 0) + (m[2] && m[2] !== 'x' && m[3] && m[3] !== 'x' ? 1 : 0)
	const num = (s: string | undefined) => (s && s !== 'x' ? Number(s) : 0)
	return { parts: [Number(m[1]), num(m[2]), num(m[3])], given }
}

function compare(a: Parts, b: Parts): number {
	return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}

/** Every space-separated part must match. A bare version matches everything it starts with. */
export function inRange(version: string, range: string): boolean {
	const v = parse(version)
	if (!v) return false
	return range
		.trim()
		.split(/\s+/)
		.every((part) => {
			const m = /^(>=|<=|>|<|=)?(.+)$/.exec(part)
			const want = m && parse(m[2]!)
			if (!want) throw new Error(`Not a version range: "${range}"`)
			const c = compare(v.parts, want.parts)
			switch (m![1]) {
				case '>=':
					return c >= 0
				case '<=':
					return c <= 0
				case '>':
					return c > 0
				case '<':
					// A pre-release of the limit (v1.0.0-beta.1 against <1.0.0) counts as below it.
					return c < 0 || (c === 0 && want.given === 3 && /^v?\d+\.\d+\.\d+-/.test(version.trim()))
				default:
					return v.parts.slice(0, want.given).every((n, i) => n === want.parts[i])
			}
		})
}

/** 'v2.1.0' and '2.1.0' name the same version. */
export const normalizeTag = (tag: string): string => tag.trim().replace(/^v/, '')
export const sameTag = (a: string, b: string): boolean => normalizeTag(a) === normalizeTag(b)
