// The addresses other devices can use to reach this computer.
import { hostname, networkInterfaces } from 'node:os'
import { run } from '../engine/command.ts'

/** Read again every time: a laptop changes networks while the app runs. */
export const ownAddresses = (): string[] =>
	Object.values(networkInterfaces())
		.flatMap((list) => list ?? [])
		.filter((a) => a.family === 'IPv4' && !a.internal)
		.map((a) => a.address)

/** Tailscale gives every device an address in 100.64.0.0/10. */
export const isTailscale = (address: string): boolean => {
	const [a, b] = address.split('.').map(Number)
	return a === 100 && b! >= 64 && b! < 128
}

/** This computer's name in Tailscale, e.g. "desk.example.ts.net". Nothing if Tailscale isn't there. */
export async function tailscaleName(): Promise<string | undefined> {
	for (const command of ['tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale']) {
		try {
			const status = JSON.parse((await run(command, ['status', '--json'], { timeoutMs: 3000 })).stdout) as { Self?: { DNSName?: string } }
			const name = status.Self?.DNSName?.replace(/\.$/, '').toLowerCase()
			if (name) return name
		} catch {
			// Not installed there, or not running.
		}
	}
	return undefined
}

/** Every name this computer goes by, long and short. */
export function ownNames(tailscale: string | undefined): string[] {
	const names = [hostname(), tailscale].filter((n) => n !== undefined).map((n) => n.toLowerCase())
	return [...new Set(names.flatMap((n) => [n, n.split('.')[0]!]))]
}
