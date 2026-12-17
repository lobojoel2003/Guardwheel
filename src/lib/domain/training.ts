import type { Guard, ID, TrainingSession } from './types.ts';

export const SUGGESTED_TOPICS = [
	'Scanning and the 10/20 protection rule',
	'Active drowning victim rescue',
	'Passive submerged victim rescue',
	'Spinal injury management',
	'CPR/AED with bag-valve mask',
	'First aid and bleeding control',
	'Emergency action plan walkthrough',
	'Rotation procedure and relief hand-off',
	'Unannounced vigilance drill',
	'Weather and lightning procedures',
	'Chemical and fecal incident response',
	'Customer service and rule enforcement'
];

export interface GuardTrainingSummary {
	guardId: ID;
	sessions: number;
	minutes: number;
	lastDate: string | null;
}

/** Minutes and sessions attended per guard, in roster order. */
export function trainingByGuard(
	sessions: TrainingSession[],
	guards: Guard[]
): GuardTrainingSummary[] {
	return guards.map((guard) => {
		const attended = sessions.filter((s) => s.attendees.includes(guard.id));
		return {
			guardId: guard.id,
			sessions: attended.length,
			minutes: attended.reduce((sum, s) => sum + s.durationMin, 0),
			lastDate:
				attended
					.map((s) => s.date)
					.sort()
					.pop() ?? null
		};
	});
}

export interface TrainingTotals {
	sessions: number;
	minutes: number;
	/** Person-minutes: duration × attendees. */
	personMinutes: number;
	averageAttendance: number;
}

export function trainingTotals(sessions: TrainingSession[]): TrainingTotals {
	const minutes = sessions.reduce((sum, s) => sum + s.durationMin, 0);
	const personMinutes = sessions.reduce((sum, s) => sum + s.durationMin * s.attendees.length, 0);
	const averageAttendance = sessions.length
		? sessions.reduce((sum, s) => sum + s.attendees.length, 0) / sessions.length
		: 0;
	return { sessions: sessions.length, minutes, personMinutes, averageAttendance };
}

export function parseTopics(text: string): string[] {
	return text
		.split(/[,;\n]/)
		.map((t) => t.trim())
		.filter(Boolean);
}
