/**
 * Guardwheel domain model. Everything is plain JSON so it can be stored in
 * localStorage, exported as a backup file and moved to a deck tablet.
 */

export type ID = string;

/** "HH:MM" 24-hour clock time. */
export type ClockTime = string;

/** "YYYY-MM-DD" calendar date. */
export type ISODate = string;

export interface CertType {
	id: ID;
	name: string;
	/** 2–4 letter badge, e.g. "DW". */
	short: string;
	description: string;
}

export interface GuardCert {
	certId: ID;
	/** Expiry date; null when the certification does not expire. */
	expires: ISODate | null;
}

export interface Guard {
	id: ID;
	name: string;
	certs: GuardCert[];
	/** Used only to decide whether minor work-hour rules apply. */
	birthDate: ISODate | null;
	notes: string;
	active: boolean;
}

/** Facility coordinates are metres from the top-left of the drawing. */
export interface Point {
	x: number;
	y: number;
}

export type ShapeKind = 'pool' | 'deep' | 'shallow' | 'feature';

export interface PoolShape {
	id: ID;
	name: string;
	kind: ShapeKind;
	points: Point[];
}

export interface Stand {
	id: ID;
	name: string;
	/** Short code painted on the chair, e.g. "A". */
	code: string;
	pos: Point;
	/** Zone of patron surveillance this stand is responsible for. */
	zone: Point[];
	requiredCerts: ID[];
	/** Optional hours for stands that are not open all day (e.g. a slide). */
	openFrom: ClockTime | null;
	openUntil: ClockTime | null;
	notes: string;
}

export interface Facility {
	name: string;
	address: string;
	/** Drawing size in metres. */
	width: number;
	height: number;
	shapes: PoolShape[];
	stands: Stand[];
	/** Rotation order: guards push forward through stands in this order. */
	wheelOrder: ID[];
	/** First entry closes first when the deck is short-staffed. */
	closureOrder: ID[];
	/** Where relieved guards rest; used for walking distances. */
	breakRoom: Point;
}

export interface MinorTier {
	id: ID;
	label: string;
	/** Applies to guards younger than this age on the day worked. */
	underAge: number;
	maxDailyMin: number | null;
	maxSchoolDayMin: number | null;
	earliestStart: ClockTime | null;
	latestEnd: ClockTime | null;
	/** A meal break is required once a shift is longer than this. */
	breakAfterMin: number | null;
	breakDurationMin: number;
}

export interface BreakPolicy {
	enabled: boolean;
	afterMin: number;
	durationMin: number;
}

export interface Rules {
	/** Minutes a guard spends at each stand before the wheel turns. */
	intervalMin: number;
	/** Longest continuous surveillance allowed (MAHC: 60). */
	maxContinuousMin: number;
	/** Minimum off-surveillance time that counts as relief (Utah: 10). */
	minReliefMin: number;
	adultBreak: BreakPolicy;
	minorTiers: MinorTier[];
	/** Free text reference printed on the written plan. */
	jurisdiction: string;
}

export interface Shift {
	id: ID;
	guardId: ID;
	start: ClockTime;
	end: ClockTime;
}

export type StaffingEventKind = 'leave' | 'arrive' | 'close' | 'reopen';

export interface StaffingEvent {
	id: ID;
	kind: StaffingEventKind;
	/** Minutes after midnight when the change takes effect. */
	at: number;
	guardId?: ID;
	standId?: ID;
	/** For "arrive": minutes after midnight the guard can stay until. */
	until?: number;
	note: string;
	/** ISO timestamp when the change was logged on the deck. */
	loggedAt: string;
}

export type SlotState = 'stand' | 'relief' | 'break' | 'off';

export type CellState = 'covered' | 'uncovered' | 'closed';

export type Severity = 'critical' | 'serious' | 'warning' | 'info';

export interface Issue {
	severity: Severity;
	code: string;
	message: string;
	guardId?: ID;
	standId?: ID;
	slot?: number;
}

export interface Closure {
	standId: ID;
	fromSlot: number;
	/** Exclusive. */
	toSlot: number;
	reason: 'understaffed' | 'no-qualified' | 'scheduled';
}

export interface ScheduleMetrics {
	coveragePct: number;
	coveredCells: number;
	uncoveredCells: number;
	closedCells: number;
	maxContinuousMin: number;
	surveillanceMin: Record<ID, number>;
	longestRunMin: Record<ID, number>;
	rotations: number;
	solveMs: number;
}

export interface Schedule {
	date: ISODate;
	/** Minutes after midnight of slot 0. */
	start: number;
	intervalMin: number;
	slotCount: number;
	standIds: ID[];
	/** grid[slot][standIndex] = guard id, or null when nobody is on the stand. */
	grid: (ID | null)[][];
	/** cells[slot][standIndex]. */
	cells: CellState[][];
	/** Per-guard state of every slot. */
	status: Record<ID, SlotState[]>;
	/** Slots copied unchanged from the previous plan (history). */
	frozenSlots: number;
	generatedAt: string;
	seed: number;
	revision: number;
	/** Fingerprint of the inputs the plan was built from, to detect stale plans. */
	inputHash?: string;
	closures: Closure[];
	issues: Issue[];
	metrics: ScheduleMetrics;
}

export interface DayPlan {
	date: ISODate;
	open: ClockTime;
	close: ClockTime;
	schoolDay: boolean;
	shifts: Shift[];
	events: StaffingEvent[];
	schedule: Schedule | null;
}

export interface TrainingSession {
	id: ID;
	date: ISODate;
	durationMin: number;
	topics: string[];
	instructor: string;
	attendees: ID[];
	notes: string;
}

export interface AppData {
	schemaVersion: number;
	facility: Facility;
	certTypes: CertType[];
	guards: Guard[];
	rules: Rules;
	days: Record<ISODate, DayPlan>;
	training: TrainingSession[];
	settings: {
		season: string;
		preparedBy: string;
		sound: boolean;
		/** True while the bundled sample facility is loaded. */
		demo: boolean;
	};
}
