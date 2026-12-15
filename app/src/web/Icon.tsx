import type { ReactNode } from 'react'

const SHAPES = {
	dot: <circle cx="8" cy="8" r="2.2" fill="currentColor" stroke="none" />,
	again: <path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.4v2.9h-2.9" />,
	clock: (
		<>
			<circle cx="8" cy="8" r="6" />
			<path d="M8 4.8V8l2.2 1.5" />
		</>
	),
	spinner: <path d="M8 2a6 6 0 1 1-6 6" />,
	pause: <path d="M5.8 4v8M10.2 4v8" />,
	failed: (
		<>
			<circle cx="8" cy="8" r="6" />
			<path d="m6 6 4 4M10 6l-4 4" />
		</>
	),
	pencil: <path d="m3 13 .7-2.9 7.2-7.2 2.2 2.2-7.2 7.2zM9.4 4.4l2.2 2.2" />,
	out: <path d="M6 3.5h6.5V10M12.5 3.5 4 12" />,
	check: <path d="m3 8.6 3.2 3.2L13 4.9" />,
	back: <path d="M6.3 3 3 6.3l3.3 3.3M3 6.3h6.6a3.4 3.4 0 0 1 0 6.8H7.5" />,
	person: (
		<>
			<circle cx="8" cy="5.2" r="2.6" />
			<path d="M3 13.6c.6-2.7 2.6-4 5-4s4.4 1.3 5 4" />
		</>
	),
	dash: <path d="M4 8h8" />,
	chevron: <path d="m6 3.5 4.5 4.5L6 12.5" />,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof SHAPES

/** Always next to words that say the same, so it's hidden from screen readers. */
export const Icon = ({ name, tone }: { name: IconName; tone?: string }) => (
	<svg className={`icon ${name} ${tone ?? ''}`} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
		{SHAPES[name]}
	</svg>
)
