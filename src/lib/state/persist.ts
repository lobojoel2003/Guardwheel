import { DEFAULT_CERT_TYPES, DEFAULT_RULES } from '../domain/rules.ts';
import { SCHEMA_VERSION, emptyData } from '../domain/sample.ts';
import type { AppData } from '../domain/types.ts';

export const STORAGE_KEY = 'guardwheel:data';

export class ImportError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ImportError';
	}
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates and upgrades stored or imported data. Missing optional sections
 * are filled with defaults; structurally broken files are rejected.
 */
export function migrate(raw: unknown, today: string): AppData {
	if (!isObject(raw)) throw new ImportError('The file is not a Guardwheel backup.');
	const version = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0;
	if (version > SCHEMA_VERSION) {
		throw new ImportError(
			`This backup was made by a newer Guardwheel (schema ${version}). Update the app first.`
		);
	}
	if (!isObject(raw.facility) || !Array.isArray((raw.facility as Record<string, unknown>).stands)) {
		throw new ImportError('The backup has no facility drawing.');
	}
	if (!Array.isArray(raw.guards)) throw new ImportError('The backup has no guard roster.');

	const base = emptyData(today);
	const facility = { ...base.facility, ...(raw.facility as object) } as AppData['facility'];
	facility.shapes ??= [];
	facility.wheelOrder ??= facility.stands.map((s) => s.id);
	facility.closureOrder ??= [];
	facility.breakRoom ??= { x: facility.width - 3, y: facility.height - 3 };
	for (const stand of facility.stands) {
		stand.zone ??= [];
		stand.requiredCerts ??= [];
		stand.openFrom ??= null;
		stand.openUntil ??= null;
		stand.notes ??= '';
	}

	const rules = { ...DEFAULT_RULES, ...(isObject(raw.rules) ? raw.rules : {}) } as AppData['rules'];
	rules.adultBreak = { ...DEFAULT_RULES.adultBreak, ...(rules.adultBreak ?? {}) };
	rules.minorTiers = Array.isArray(rules.minorTiers) ? rules.minorTiers : DEFAULT_RULES.minorTiers;

	const days = isObject(raw.days) ? (raw.days as AppData['days']) : base.days;
	for (const d of Object.values(days)) {
		d.events ??= [];
		d.shifts ??= [];
		d.schedule ??= null;
		d.schoolDay ??= false;
	}

	return {
		schemaVersion: SCHEMA_VERSION,
		facility,
		certTypes:
			Array.isArray(raw.certTypes) && raw.certTypes.length > 0
				? (raw.certTypes as AppData['certTypes'])
				: DEFAULT_CERT_TYPES,
		guards: (raw.guards as AppData['guards']).map((g) => ({
			...g,
			certs: g.certs ?? [],
			birthDate: g.birthDate ?? null,
			notes: g.notes ?? '',
			active: g.active ?? true
		})),
		rules,
		days,
		training: Array.isArray(raw.training) ? (raw.training as AppData['training']) : [],
		settings: {
			...base.settings,
			...(isObject(raw.settings) ? raw.settings : {})
		} as AppData['settings']
	};
}

export function serialize(data: AppData): string {
	return JSON.stringify(data, null, 2);
}

export function parseBackup(text: string, today: string): AppData {
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		throw new ImportError('The file is not valid JSON.');
	}
	return migrate(raw, today);
}
