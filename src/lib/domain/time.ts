import type { ClockTime, ISODate } from './types.ts';

const CLOCK = /^([01]?\d|2[0-4]):([0-5]\d)$/;

/** "13:45" -> 825. Returns NaN for malformed input. */
export function toMinutes(time: ClockTime): number {
	const match = CLOCK.exec(time.trim());
	if (!match) return Number.NaN;
	const minutes = Number(match[1]) * 60 + Number(match[2]);
	return minutes > 24 * 60 ? Number.NaN : minutes;
}

/** 825 -> "13:45". Values are clamped to 00:00–24:00. */
export function toClock(minutes: number): ClockTime {
	const m = Math.max(0, Math.min(24 * 60, Math.round(minutes)));
	const h = Math.floor(m / 60);
	return `${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** 825 -> "1:45 PM" for display on the deck. */
export function toClock12(minutes: number): string {
	const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
	const h = Math.floor(m / 60);
	const suffix = h < 12 ? 'AM' : 'PM';
	const h12 = h % 12 === 0 ? 12 : h % 12;
	return `${h12}:${String(m % 60).padStart(2, '0')} ${suffix}`;
}

/** 95 -> "1 h 35 min". */
export function formatDuration(minutes: number): string {
	const m = Math.round(minutes);
	if (m < 60) return `${m} min`;
	const h = Math.floor(m / 60);
	const rest = m % 60;
	return rest === 0 ? `${h} h` : `${h} h ${rest} min`;
}

/** Seconds -> "04:59". */
export function formatCountdown(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	const m = Math.floor(s / 60);
	return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function isValidClock(time: string): boolean {
	return !Number.isNaN(toMinutes(time));
}

/** Local calendar date of a Date object as YYYY-MM-DD. */
export function isoDate(date: Date): ISODate {
	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, '0');
	const d = String(date.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

export function isValidDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const [y, m, d] = value.split('-').map(Number);
	const date = new Date(Date.UTC(y, m - 1, d));
	return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: ISODate, b: ISODate): number {
	const [ay, am, ad] = a.split('-').map(Number);
	const [by, bm, bd] = b.split('-').map(Number);
	return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export function addDays(date: ISODate, days: number): ISODate {
	const [y, m, d] = date.split('-').map(Number);
	const next = new Date(Date.UTC(y, m - 1, d + days));
	return next.toISOString().slice(0, 10);
}

/** Age in whole years on a given date. */
export function ageOn(birthDate: ISODate, on: ISODate): number {
	const [by, bm, bd] = birthDate.split('-').map(Number);
	const [y, m, d] = on.split('-').map(Number);
	let age = y - by;
	if (m < bm || (m === bm && d < bd)) age -= 1;
	return age;
}

/** "2026-07-04" -> "Saturday, July 4, 2026". */
export function longDate(date: ISODate): string {
	const [y, m, d] = date.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
		weekday: 'long',
		year: 'numeric',
		month: 'long',
		day: 'numeric',
		timeZone: 'UTC'
	});
}

/** "2026-07-04" -> "Jul 4, 2026". */
export function shortDate(date: ISODate): string {
	const [y, m, d] = date.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
		year: 'numeric',
		month: 'short',
		day: 'numeric',
		timeZone: 'UTC'
	});
}

/** Minutes after local midnight for a Date. */
export function minutesOfDay(date: Date): number {
	return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}
