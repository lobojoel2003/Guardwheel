import { hashString } from '../domain/ids.ts';
import { emptyData, sampleData } from '../domain/sample.ts';
import { isoDate } from '../domain/time.ts';
import type {
	AppData,
	DayPlan,
	Guard,
	ID,
	ISODate,
	Schedule,
	Stand,
	StaffingEvent
} from '../domain/types.ts';
import { solve } from '../solver/solve.ts';
import { standColor, standInk } from '../ui/colors.ts';
import { STORAGE_KEY, migrate } from './persist.ts';

const browser = typeof window !== 'undefined' && typeof localStorage !== 'undefined';

function load(today: ISODate): AppData {
	if (browser) {
		const text = localStorage.getItem(STORAGE_KEY);
		if (text) {
			try {
				return migrate(JSON.parse(text), today);
			} catch (error) {
				console.error('Guardwheel: stored data could not be read, starting fresh.', error);
				localStorage.setItem(`${STORAGE_KEY}:corrupt:${Date.now()}`, text);
			}
		}
	}
	return sampleData(today);
}

class Store {
	data = $state<AppData>(load(isoDate(new Date())));
	/** Date being planned on the Plan page and run on the deck. */
	date = $state<ISODate>(isoDate(new Date()));
	saveError = $state<string | null>(null);

	constructor() {
		if (!browser) return;
		$effect.root(() => {
			$effect(() => {
				const text = JSON.stringify(this.data);
				try {
					localStorage.setItem(STORAGE_KEY, text);
					this.saveError = null;
				} catch (error) {
					this.saveError = error instanceof Error ? error.message : 'Storage is full';
				}
			});
		});
		// Keep tabs (planner laptop and deck tablet in the same browser) in sync.
		window.addEventListener('storage', (event) => {
			if (event.key === STORAGE_KEY && event.newValue) {
				try {
					this.data = migrate(JSON.parse(event.newValue), this.date);
				} catch {
					/* ignore partial writes */
				}
			}
		});
	}

	get facility() {
		return this.data.facility;
	}

	get guards() {
		return this.data.guards;
	}

	guard(id: ID | null | undefined): Guard | undefined {
		return id ? this.data.guards.find((g) => g.id === id) : undefined;
	}

	guardName(id: ID | null | undefined): string {
		return this.guard(id)?.name ?? 'Unknown guard';
	}

	stand(id: ID | null | undefined): Stand | undefined {
		return id ? this.data.facility.stands.find((s) => s.id === id) : undefined;
	}

	standName(id: ID | null | undefined): string {
		return this.stand(id)?.name ?? 'Removed stand';
	}

	standIndex(id: ID): number {
		return this.data.facility.stands.findIndex((s) => s.id === id);
	}

	standColor(id: ID): string {
		return standColor(this.standIndex(id));
	}

	standInk(id: ID): string {
		return standInk(this.standIndex(id));
	}

	certName(id: ID): string {
		return this.data.certTypes.find((c) => c.id === id)?.name ?? id;
	}

	/**
	 * The plan for a date, created from the most recent earlier day as a template.
	 * Mutates state: call from event handlers or effects, never from `$derived`.
	 */
	ensureDay(date: ISODate = this.date): DayPlan {
		const existing = this.data.days[date];
		if (existing) return existing;
		const previous = Object.keys(this.data.days)
			.filter((d) => d < date)
			.sort()
			.pop();
		const template = previous ? this.data.days[previous] : null;
		const fresh: DayPlan = {
			date,
			open: template?.open ?? '10:00',
			close: template?.close ?? '18:00',
			schoolDay: false,
			shifts: (template?.shifts ?? [])
				.filter((s) => this.guard(s.guardId)?.active)
				.map((s) => ({ ...s, id: `${s.id.split('@')[0]}@${date}` })),
			events: [],
			schedule: null
		};
		this.data.days[date] = fresh;
		return this.data.days[date];
	}

	hasDay(date: ISODate): boolean {
		return date in this.data.days;
	}

	/** Fingerprint of everything a day's plan depends on. */
	inputHash(date: ISODate = this.date): string {
		const day = this.data.days[date];
		if (!day) return '';
		const { facility, guards, rules } = this.data;
		return String(
			hashString(
				JSON.stringify([facility, guards, rules, day.open, day.close, day.schoolDay, day.shifts])
			)
		);
	}

	/** True when the stored plan was built from different inputs. */
	isStale(date: ISODate = this.date): boolean {
		const schedule = this.data.days[date]?.schedule;
		return (
			!!schedule && schedule.inputHash !== undefined && schedule.inputHash !== this.inputHash(date)
		);
	}

	/** Builds the rotation for a day from scratch (keeping logged staffing changes) and stores it. */
	buildPlan(date: ISODate = this.date): Schedule {
		const day = this.ensureDay(date);
		const snapshot = $state.snapshot(this.data);
		const schedule = solve({
			facility: snapshot.facility,
			guards: snapshot.guards,
			rules: snapshot.rules,
			day: snapshot.days[date],
			certTypes: snapshot.certTypes
		});
		schedule.inputHash = this.inputHash(date);
		day.schedule = schedule;
		return schedule;
	}

	/** Proposes a rebuilt wheel after staffing events, without saving it. */
	proposeReplan(date: ISODate, events: StaffingEvent[], fromMinute: number): Schedule {
		const snapshot = $state.snapshot(this.data);
		const day = snapshot.days[date] ?? $state.snapshot(this.ensureDay(date));
		return solve({
			facility: snapshot.facility,
			guards: snapshot.guards,
			rules: snapshot.rules,
			day: { ...day, events: [...day.events, ...events] },
			previous: day.schedule,
			fromMinute,
			certTypes: snapshot.certTypes
		});
	}

	commitReplan(date: ISODate, events: StaffingEvent[], schedule: Schedule) {
		const day = this.ensureDay(date);
		day.events.push(...events);
		schedule.inputHash = this.inputHash(date);
		day.schedule = schedule;
	}

	loadSample() {
		this.data = sampleData(this.date);
	}

	startFresh() {
		this.data = emptyData(this.date);
	}

	replaceData(data: AppData) {
		this.data = data;
	}
}

export const store = new Store();
