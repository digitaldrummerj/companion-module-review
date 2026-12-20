// Types shared by the engine, the server and the page.

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'nice' | 'next' | 'note'
export type Scope = 'tag' | 'module' | 'both'
export type Classification = 'new' | 'regression' | 'pre-existing'

export interface SeverityInfo {
	id: Severity
	/** Finding id prefix in the review, e.g. C1. Notes have no id. */
	prefix: string
	label: string
	heading: string
	blocking: boolean
}

/** In report order. */
export const SEVERITIES: readonly SeverityInfo[] = [
	{ id: 'critical', prefix: 'C', label: 'Critical', heading: '🔴 Critical', blocking: true },
	{ id: 'high', prefix: 'H', label: 'High', heading: '🟠 High', blocking: true },
	{ id: 'medium', prefix: 'M', label: 'Medium', heading: '🟡 Medium', blocking: false },
	{ id: 'low', prefix: 'L', label: 'Low', heading: '🟢 Low', blocking: false },
	{ id: 'nice', prefix: 'N', label: 'Nice to have', heading: '💡 Nice to Have', blocking: false },
	{ id: 'next', prefix: 'NR', label: 'Next release', heading: '🔮 Next Release', blocking: false },
	{ id: 'note', prefix: '', label: 'Note', heading: '📝 Additional Notes', blocking: false },
]

export function severityInfo(id: Severity): SeverityInfo {
	const info = SEVERITIES.find((s) => s.id === id)
	if (!info) throw new Error(`Unknown severity: ${id}`)
	return info
}

export function isSeverity(value: unknown): value is Severity {
	return SEVERITIES.some((s) => s.id === value)
}

// ── Rules ────────────────────────────────────────────────────────────────────

export type CheckKind = 'script' | 'ai' | 'script-then-ai'

/** Which script result feeds a rule: a check id, optionally limited to some files. */
export interface RuleSource {
	check: string
	files?: string[]
}

export interface RuleApplies {
	/** Version range of @companion-module/base, e.g. ">=2.1", "1.x", ">=1.12 <2". */
	api?: string
	language?: 'ts' | 'js'
	/**
	 * new = never published; update = published before; first-stable = the first version from 1.0.0 on,
	 * so a new module or one that was only published as 0.x.
	 */
	release?: 'new' | 'update' | 'first-stable'
	/** Range for the version under review, e.g. "<1.0.0". */
	version?: string
	/** At least one of these protocols was detected. */
	protocols?: string[]
}

export interface RuleSections {
	whatGoesWrong?: string
	bad?: string
	good?: string
	notAFinding?: string
	howToCheck?: string
	howToFix?: string
}

export interface Rule {
	/** Path under rules/ without .md, e.g. "lifecycle/destroy-stops-everything". */
	id: string
	category: string
	title: string
	/** "varies": the check (script or AI) decides each time. */
	severity: Severity | 'varies'
	check: CheckKind
	/** Which AI pass reads this rule. Required for ai and script-then-ai. */
	group?: string
	applies: RuleApplies
	/** changed: only what this release changed (under tag scope). whole-module: always everything. */
	covers: 'changed' | 'whole-module'
	from: RuleSource[]
	/** Heading for findings made by a script; {file}, {files} and {count} are filled in. */
	headline?: string
	/** One finding for all hits instead of one per file. */
	combine: boolean
	/** Off unless a settings file turns it on. */
	offByDefault: boolean
	sections: RuleSections
	/** Markdown after the frontmatter. */
	body: string
	file: string
}

export interface RuleSetting {
	severity?: Severity | 'off' | 'on'
	/** Values the rule should accept, e.g. .prettierignore entries. */
	allow?: string[]
	/** Extra guidance handed to the AI with the rule. */
	note?: string
	reason?: string
}

/** A finding the reviewer never wants to see again for one module. */
export interface Dismissal {
	rule: string
	about: string
	reason?: string
	date?: string
}

export interface RuleSettingsFile {
	rules: Record<string, RuleSetting>
	dismissed: Dismissal[]
}

export interface EffectiveRule extends Rule {
	on: boolean
	/** Why the rule is off or doesn't apply. */
	offReason?: string
	/** Where the setting came from. */
	settingFrom?: 'everywhere' | 'module'
	setting?: RuleSetting
	defaultSeverity: Severity | 'varies'
}

// ── Reviews ──────────────────────────────────────────────────────────────────

export interface CodeLocation {
	file: string
	line?: number
	endLine?: number
}

export interface Evidence extends CodeLocation {
	code: string
}

export type Verification = 'not-needed' | 'pending' | 'verified' | 'uncertain' | 'refuted' | 'failed'

export interface FindingText {
	title: string
	whatGoesWrong: string
	whyItHappens: string
	howToFix: string
	confirmBy: string
	/** Set on findings opened from an older review file: the whole text as one block. */
	body?: string
}

export interface Finding extends FindingText {
	uid: string
	ruleId: string
	severity: Severity
	/** Notes only: show it near the top, in the Issues list. */
	noteAtTop?: boolean
	classification?: Classification
	locations: CodeLocation[]
	evidence: Evidence[]
	source: {
		kind: 'script' | 'ai' | 'follow-up' | 'manual' | 'imported'
		/** Script check id, or AI pass. */
		detail?: string
		/** Source line from an imported review, kept as written. */
		label?: string
	}
	verification: Verification
	verificationReason?: string
	status: 'open' | 'dropped'
	/** merge: another finding describes the same problem. */
	droppedBy?: 'engine' | 'merge' | 'verifier' | 'reviewer'
	dropReason?: string
	/** The finding this one was merged into. */
	mergedInto?: string
	/** Ticked off: fixed in a resubmitted version. */
	done?: boolean
	/** The text as the check wrote it, kept once the reviewer edits it. */
	original?: FindingText & { severity: Severity }
}

export interface Assumption {
	uid: string
	text: string
	basedOn: string
	findings: string[]
}

export interface PriorFinding {
	id: string
	title: string
	status: 'fixed' | 'still-open' | 'no-longer-applies' | 'cannot-tell'
	explanation: string
	findingUid?: string
}

/** A template on GitHub, at the commit a review compared against. */
export interface TemplateSource {
	/** e.g. https://github.com/bitfocus/companion-module-template-ts */
	repo: string
	/** The full commit id. */
	commit: string
	/** Every file of the template at that commit. */
	files: string[]
}

/** A finding about a file the module doesn't have: its places name the file, but there's nothing to link to. */
export const aboutMissingFile = (f: Pick<Finding, 'source'>): boolean => f.source.kind === 'script' && f.source.detail === 'FILE-MISSING'

/** Script results of the build step. Everything else from a script comes from comparing with the template. */
export const BUILD_CHECKS = ['BUILD-INSTALL', 'BUILD-PACKAGE', 'LINT', 'TEST-FAIL']

export interface ModuleFacts {
	language: 'TS' | 'JS'
	apiLevel: string
	baseVersion: string | null
	baseVersionSource: string | null
	apiAmbiguous: boolean
	minCompanion: string | null
	protocols: string[]
	srcFiles: string[]
	repoWebUrl: string | null
	reviewCommit: string | null
	sourceLinkBase: string | null
	template?: { name: string; sha: string; date: string; pinned: boolean; dir: string; source?: TemplateSource }
	yarnrcTemplate?: { name: string; sha: string; date: string; source?: TemplateSource }
}

export type StepStatus = 'waiting' | 'running' | 'done' | 'failed' | 'skipped'

export interface RunStep {
	id: string
	label: string
	status: StepStatus
	startedAt?: string
	finishedAt?: string
	/** One line about the result, or the error. */
	message?: string
	/** The latest thing this step did. */
	activity?: string
	/** AI passes: how each rule came out. */
	rules?: { ruleId: string; result: 'ok' | 'violated' | 'not-applicable' | 'not-reported' }[]
}

export type RunStatus = 'queued' | 'running' | 'stopped' | 'failed' | 'finished' | 'imported'

export interface Delivery {
	commit?: string
	pushedAt?: string
	pushError?: string
	/** Portal status last seen for the version, e.g. PENDING, APPROVED. */
	portalStatus?: string
	deliveredAt?: string
	/** The reviewer sent it some other way and marked it as settled. */
	settledByHand?: boolean
	build?: { outcome: 'waiting' | 'published' | 'failed' | 'rejected'; logUrl?: string | null; checkedAt: string }
	/** Claude clicking Request changes or Approve in your browser, after the push. */
	portalAction?: PortalAction
}

export interface PortalAction {
	state: 'running' | 'done' | 'failed'
	startedAt: string
	/** What Claude is doing right now. */
	activity?: string
	problem?: string
}

export interface Review {
	id: string
	module: string
	tag: string
	previousTag: string | null
	newModule: boolean
	scope: Scope
	createdAt: string
	updatedAt: string
	runStatus: RunStatus
	runError?: string
	steps: RunStep[]
	facts?: ModuleFacts
	warnings: string[]
	findings: Finding[]
	assumptions: Assumption[]
	followUp?: { file: string; tag: string; date: string; verdict: string; findings: PriorFinding[] }
	/** Meta rows and sections of an imported review that the app doesn't edit. */
	imported?: { title: string; meta: string; extraSections: string[] }
	/** File name under reviews/<module>/. Set once the first version is written. */
	fileName: string
	/** sha256 of the file as last written, to notice edits made outside the app. */
	writtenHash?: string
	changedOutside?: boolean
	lint: LintIssue[]
	delivery?: Delivery
}

export interface ChatMessage {
	id: string
	from: 'you' | 'claude'
	text: string
	at: string
	/** waiting: yours, sent while Claude was still answering. */
	status: 'waiting' | 'running' | 'done' | 'stopped' | 'failed'
	/** The finding it's about, as it was named then. */
	about?: string
	/** What Claude looked at. */
	steps?: string[]
	/** What Claude changed in the review. */
	changes?: string[]
	error?: string
	finishedAt?: string
}

export interface LintIssue {
	line: number
	rule: string
	message: string
}

// ── Sidebar ──────────────────────────────────────────────────────────────────

export type ThreadState =
	| 'to-review' // pending in the portal, nothing done yet
	| 'resubmitted' // reviewed and sent, but the maintainer submitted it again
	| 'queued'
	| 'running'
	| 'stopped'
	| 'failed'
	| 'editing' // findings are ready, not sent
	| 'sent' // pushed, the portal still shows it as pending
	| 'left-queue' // not marked as sent, but no longer pending
	| 'taken' // somebody else reviews this module
	| 'settled'

/** Nothing left for you to do. */
/** How the message of a review that met an old template starts. */
export const OLD_TEMPLATE = 'Your copy of the template is out of date'

export const isSettled = (t: Pick<Thread, 'state'>): boolean => t.state === 'settled' || t.state === 'taken'

export type Verdict = 'approved' | 'changes' | 'withdrawn'

export interface Thread {
	module: string
	tag: string
	state: ThreadState
	newModule: boolean | null
	submittedAt: string | null
	reviewedAt: string | null
	reviewId: string | null
	/** Review files for this version, newest first. */
	files: string[]
	verdict: Verdict | null
	/** The review didn't start, because you couldn't be made the reviewer. */
	notAssigned?: boolean
	/** The review stopped, because your copy of the module templates was out of date. */
	oldTemplate?: boolean
	/** Claude is answering you about this review. */
	answering?: boolean
	blocking: number | null
	open: number | null
}

export interface ModuleGroup {
	module: string
	threads: Thread[]
	/** Sort key for active modules: when the oldest waiting version was submitted. */
	waitingSince: string | null
	/** Who reviews it in the portal. null: nobody. Missing: not looked up yet. */
	reviewer?: string | null
	/** You are being assigned right now. */
	assigning?: boolean
}

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const

export interface AppSettings {
	/** Blank = the account's default model. */
	model: string
	/** Blank = the model's own default. */
	effort: '' | (typeof EFFORTS)[number]
	/** Reviews that may run at the same time. */
	parallelReviews: number
	defaultScope: Scope
	runBuild: boolean
}

export const MOST_REVIEWS = 10
export const DEFAULT_SETTINGS: AppSettings = {
	model: '',
	effort: '',
	parallelReviews: MOST_REVIEWS,
	defaultScope: 'tag',
	runBuild: true,
}

export interface PlanUsage {
	window: string
	utilization: number
	resetsAt: string | null
	seenAt: string
}

export interface Workspace {
	root: string
	platform: string
	branch: string
	user: string | null
	repoUrl: string | null
	queueFetchedAt: string | null
	queueError: string | null
	settings: AppSettings
	usage: PlanUsage | null
}

export interface DoctorCheck {
	id: string
	label: string
	ok: boolean
	detail: string
	fix?: string
}

export const blockingFindings = (review: Pick<Review, 'findings'>): Finding[] => review.findings.filter((f) => f.status === 'open' && severityInfo(f.severity).blocking)
