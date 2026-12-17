import { ageOn, daysBetween, formatDuration, toMinutes } from './time.ts';
import type { CertType, Guard, ISODate, MinorTier, Rules, Stand } from './types.ts';

/** Built-in certification ids. Facilities can add their own. */
export const CERT = {
	lifeguard: 'lifeguard',
	deepWater: 'deep-water',
	slide: 'slide',
	waterfront: 'waterfront'
} as const;

export const DEFAULT_CERT_TYPES: CertType[] = [
	{
		id: CERT.lifeguard,
		name: 'Lifeguard',
		short: 'LG',
		description: 'Current lifeguard certification with CPR/AED and first aid.'
	},
	{
		id: CERT.deepWater,
		name: 'Deep water',
		short: 'DW',
		description: 'Qualified for water deeper than 5 ft (1.5 m), including diving wells.'
	},
	{
		id: CERT.slide,
		name: 'Slide & attractions',
		short: 'SL',
		description: 'Trained on waterslide dispatch, landing zones and attraction rules.'
	},
	{
		id: CERT.waterfront,
		name: 'Waterfront',
		short: 'WF',
		description: 'Waterfront module for open-water or lake areas.'
	}
];

export const DEFAULT_MINOR_TIERS: MinorTier[] = [
	{
		id: 'under-16',
		label: 'Under 16 (FLSA 14–15)',
		underAge: 16,
		maxDailyMin: 8 * 60,
		maxSchoolDayMin: 3 * 60,
		earliestStart: '07:00',
		latestEnd: '21:00',
		breakAfterMin: 5 * 60,
		breakDurationMin: 30
	},
	{
		id: 'under-18',
		label: '16–17',
		underAge: 18,
		maxDailyMin: null,
		maxSchoolDayMin: null,
		earliestStart: null,
		latestEnd: null,
		breakAfterMin: 5 * 60,
		breakDurationMin: 30
	}
];

export const DEFAULT_RULES: Rules = {
	intervalMin: 15,
	maxContinuousMin: 60,
	minReliefMin: 10,
	adultBreak: { enabled: true, afterMin: 6 * 60, durationMin: 30 },
	minorTiers: DEFAULT_MINOR_TIERS,
	jurisdiction: 'CDC Model Aquatic Health Code (MAHC) 6.3 — lifeguard staffing plan and rotation'
};

export const INTERVAL_CHOICES = [10, 15, 20, 30] as const;

/** Problems with the rule set itself; empty when the rules are usable. */
export function validateRules(rules: Rules): string[] {
	const problems: string[] = [];
	if (!Number.isFinite(rules.intervalMin) || rules.intervalMin < 5 || rules.intervalMin > 60) {
		problems.push('Rotation interval must be between 5 and 60 minutes.');
	}
	if (rules.maxContinuousMin < rules.intervalMin) {
		problems.push(
			`The rotation interval (${rules.intervalMin} min) is longer than the continuous surveillance limit (${rules.maxContinuousMin} min).`
		);
	}
	if (rules.minReliefMin < 0) problems.push('Minimum relief cannot be negative.');
	if (rules.adultBreak.enabled && rules.adultBreak.durationMin <= 0) {
		problems.push('Adult break duration must be positive.');
	}
	for (const tier of rules.minorTiers) {
		for (const key of ['earliestStart', 'latestEnd'] as const) {
			const value = tier[key];
			if (value !== null && Number.isNaN(toMinutes(value))) {
				problems.push(`${tier.label}: ${key} "${value}" is not a valid time.`);
			}
		}
	}
	return problems;
}

/** The minor tier that applies to a guard on a date, or null for adults. */
export function minorTierFor(guard: Guard, date: ISODate, rules: Rules): MinorTier | null {
	if (!guard.birthDate) return null;
	const age = ageOn(guard.birthDate, date);
	const tiers = [...rules.minorTiers].sort((a, b) => a.underAge - b.underAge);
	return tiers.find((tier) => age < tier.underAge) ?? null;
}

export function isMinor(guard: Guard, date: ISODate): boolean {
	return guard.birthDate !== null && ageOn(guard.birthDate, date) < 18;
}

export type CertStatus = 'valid' | 'expiring' | 'expired' | 'missing';

/** Status of one certification on a date; "expiring" within `warnDays`. */
export function certStatus(guard: Guard, certId: string, on: ISODate, warnDays = 30): CertStatus {
	const cert = guard.certs.find((c) => c.certId === certId);
	if (!cert) return 'missing';
	if (!cert.expires) return 'valid';
	const days = daysBetween(on, cert.expires);
	if (days < 0) return 'expired';
	if (days <= warnDays) return 'expiring';
	return 'valid';
}

export function hasValidCert(guard: Guard, certId: string, on: ISODate): boolean {
	const status = certStatus(guard, certId, on);
	return status === 'valid' || status === 'expiring';
}

/** True when a guard holds every certification a stand requires on that date. */
export function isQualified(guard: Guard, stand: Stand, on: ISODate): boolean {
	return guard.active && stand.requiredCerts.every((certId) => hasValidCert(guard, certId, on));
}

/** Human summary of a minor tier, for the written plan. */
export function describeTier(tier: MinorTier): string {
	const parts: string[] = [];
	if (tier.maxDailyMin !== null) parts.push(`max ${formatDuration(tier.maxDailyMin)} per day`);
	if (tier.maxSchoolDayMin !== null) {
		parts.push(`max ${formatDuration(tier.maxSchoolDayMin)} on school days`);
	}
	if (tier.earliestStart) parts.push(`not before ${tier.earliestStart}`);
	if (tier.latestEnd) parts.push(`not after ${tier.latestEnd}`);
	if (tier.breakAfterMin !== null) {
		parts.push(
			`${tier.breakDurationMin}-minute break when working more than ${formatDuration(tier.breakAfterMin)}`
		);
	}
	return parts.length ? parts.join('; ') : 'no additional limits';
}
