// Saves every review as one JSON file. Each change is written before it's reported as done, so
// closing the page or stopping the app never loses an edit.
import { EventEmitter } from 'node:events'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, writeSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Review } from '../shared/types.ts'

export function writeFileSafely(file: string, text: string): void {
	mkdirSync(dirname(file), { recursive: true })
	const temp = `${file}.${process.pid}.tmp`
	const fd = openSync(temp, 'w')
	try {
		writeSync(fd, text)
		fsyncSync(fd)
	} finally {
		closeSync(fd)
	}
	renameSync(temp, file)
}

export function readJson<T>(file: string): T | undefined {
	if (!existsSync(file)) return undefined
	return JSON.parse(readFileSync(file, 'utf8')) as T
}

export class ReviewStore extends EventEmitter<{ change: [Review]; removed: [string] }> {
	private readonly dir: string
	private readonly reviews = new Map<string, Review>()
	/** Files that couldn't be read. They stay on disk untouched. */
	readonly unreadable: string[] = []

	constructor(dataDir: string) {
		super()
		this.dir = join(dataDir, 'reviews')
		if (!existsSync(this.dir)) return
		for (const id of readdirSync(this.dir)) {
			const file = join(this.dir, id, 'review.json')
			try {
				const review = readJson<Review>(file)
				if (review) this.reviews.set(id, review)
			} catch {
				this.unreadable.push(file)
			}
		}
	}

	folder(id: string): string {
		return join(this.dir, id)
	}

	all(): Review[] {
		return [...this.reviews.values()]
	}

	get(id: string): Review | undefined {
		return this.reviews.get(id)
	}

	need(id: string): Review {
		const review = this.reviews.get(id)
		if (!review) throw new Error(`No review ${id}`)
		return review
	}

	add(review: Review): Review {
		if (this.reviews.has(review.id)) throw new Error(`Review ${review.id} exists already`)
		this.save(review)
		return review
	}

	/**
	 * Changes a review. The change is made on a copy, so one that throws leaves the review as it was.
	 * Runs without awaiting anything, so the run and the reviewer can both make changes.
	 */
	update(id: string, change: (review: Review) => void): Review {
		const next = structuredClone(this.need(id))
		change(next)
		next.updatedAt = new Date().toISOString()
		this.save(next)
		return next
	}

	/** Takes the review off the list. Its folder moves to the trash folder and can be put back by hand. */
	discard(id: string): void {
		this.need(id)
		const trash = join(dirname(this.dir), 'trash', `${id}-${Date.now()}`)
		mkdirSync(dirname(trash), { recursive: true })
		renameSync(this.folder(id), trash)
		this.reviews.delete(id)
		this.emit('removed', id)
	}

	private save(review: Review): void {
		writeFileSafely(join(this.folder(review.id), 'review.json'), JSON.stringify(review, null, '\t'))
		this.reviews.set(review.id, review)
		this.emit('change', review)
	}
}
