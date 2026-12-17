import { rectangle } from './geometry.ts';
import { CERT, DEFAULT_CERT_TYPES, DEFAULT_RULES } from './rules.ts';
import { addDays } from './time.ts';
import type { AppData, DayPlan, Facility, Guard, ISODate, TrainingSession } from './types.ts';

export const SCHEMA_VERSION = 1;

/** A fictional 50 m × 32 m aquatic centre used for the demo and the tests. */
export function sampleFacility(): Facility {
	return {
		name: 'Riverside Aquatic Center',
		address: '100 Riverside Park Dr',
		width: 50,
		height: 32,
		shapes: [
			{ id: 'shape-lap', name: 'Lap pool', kind: 'pool', points: rectangle(3, 4, 25, 13) },
			{ id: 'shape-deep', name: 'Deep end', kind: 'deep', points: rectangle(19, 4, 9, 13) },
			{
				id: 'shape-leisure',
				name: 'Leisure pool',
				kind: 'shallow',
				points: [
					{ x: 32, y: 4 },
					{ x: 47, y: 4 },
					{ x: 47, y: 15 },
					{ x: 40, y: 17 },
					{ x: 32, y: 17 }
				]
			},
			{ id: 'shape-dive', name: 'Diving well', kind: 'deep', points: rectangle(3, 21, 12, 8.5) },
			{
				id: 'shape-slide',
				name: 'Slide landing',
				kind: 'feature',
				points: rectangle(32, 21, 11, 8.5)
			}
		],
		stands: [
			{
				id: 'stand-lap',
				name: 'Lap Lanes',
				code: 'A',
				pos: { x: 11, y: 2 },
				zone: rectangle(3, 4, 16, 13),
				requiredCerts: [CERT.lifeguard],
				openFrom: null,
				openUntil: null,
				notes: 'Elevated chair, mid-pool on the north deck.'
			},
			{
				id: 'stand-deep',
				name: 'Deep End',
				code: 'B',
				pos: { x: 29.5, y: 10.5 },
				zone: rectangle(19, 4, 9, 13),
				requiredCerts: [CERT.lifeguard, CERT.deepWater],
				openFrom: null,
				openUntil: null,
				notes: 'Covers the 12 ft end and both starting blocks.'
			},
			{
				id: 'stand-leisure',
				name: 'Leisure Pool',
				code: 'C',
				pos: { x: 40, y: 2 },
				zone: [
					{ x: 32, y: 4 },
					{ x: 47, y: 4 },
					{ x: 47, y: 15 },
					{ x: 40, y: 17 },
					{ x: 32, y: 17 }
				],
				requiredCerts: [CERT.lifeguard],
				openFrom: null,
				openUntil: null,
				notes: 'Zero-depth entry; watch the spray features.'
			},
			{
				id: 'stand-slide',
				name: 'Slide Landing',
				code: 'D',
				pos: { x: 45, y: 25 },
				zone: rectangle(32, 21, 11, 8.5),
				requiredCerts: [CERT.lifeguard, CERT.slide],
				openFrom: '11:00',
				openUntil: '17:00',
				notes: 'Radio check with the slide tower before each dispatch block.'
			},
			{
				id: 'stand-dive',
				name: 'Diving Well',
				code: 'E',
				pos: { x: 17, y: 25 },
				zone: rectangle(3, 21, 12, 8.5),
				requiredCerts: [CERT.lifeguard, CERT.deepWater],
				openFrom: null,
				openUntil: null,
				notes: 'One diver on the board at a time.'
			}
		],
		wheelOrder: ['stand-lap', 'stand-deep', 'stand-leisure', 'stand-slide', 'stand-dive'],
		closureOrder: ['stand-slide', 'stand-dive', 'stand-leisure', 'stand-lap', 'stand-deep'],
		breakRoom: { x: 24, y: 19 }
	};
}

function yearsBefore(date: ISODate, years: number, extraDays = 0): ISODate {
	const [y, m, d] = date.split('-').map(Number);
	const shifted = `${String(y - years).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(Math.min(d, 28)).padStart(2, '0')}`;
	return addDays(shifted, -extraDays);
}

/** Nine fictional guards with a realistic mix of certifications and two minors. */
export function sampleGuards(today: ISODate): Guard[] {
	const inYear = addDays(today, 300);
	const lg = (expires: ISODate | null = inYear) => ({ certId: CERT.lifeguard, expires });
	const dw = { certId: CERT.deepWater, expires: null };
	const sl = { certId: CERT.slide, expires: null };
	return [
		{
			id: 'g-maya',
			name: 'Maya Chen',
			certs: [lg(), dw, sl],
			birthDate: yearsBefore(today, 24),
			notes: 'Head guard',
			active: true
		},
		{
			id: 'g-jordan',
			name: 'Jordan Reyes',
			certs: [lg(), dw],
			birthDate: yearsBefore(today, 21),
			notes: '',
			active: true
		},
		{
			id: 'g-priya',
			name: 'Priya Natarajan',
			certs: [lg(), dw, sl],
			birthDate: yearsBefore(today, 19),
			notes: 'WSI',
			active: true
		},
		{
			id: 'g-sam',
			name: 'Sam Okafor',
			certs: [lg(), sl],
			birthDate: yearsBefore(today, 20),
			notes: '',
			active: true
		},
		{
			id: 'g-ellie',
			name: 'Ellie Brooks',
			certs: [lg()],
			birthDate: yearsBefore(today, 15, 120),
			notes: '',
			active: true
		},
		{
			id: 'g-leo',
			name: 'Leo Martins',
			certs: [lg(), dw],
			birthDate: yearsBefore(today, 17, 40),
			notes: '',
			active: true
		},
		{
			id: 'g-ava',
			name: 'Ava Thompson',
			certs: [lg(), dw, sl],
			birthDate: yearsBefore(today, 27),
			notes: 'Assistant manager',
			active: true
		},
		{
			id: 'g-noah',
			name: 'Noah Patel',
			certs: [lg(addDays(today, 18))],
			birthDate: yearsBefore(today, 22),
			notes: 'Recert booked',
			active: true
		},
		{
			id: 'g-grace',
			name: 'Grace Kim',
			certs: [lg(), dw],
			birthDate: yearsBefore(today, 18, 30),
			notes: '',
			active: true
		}
	];
}

export function sampleDay(date: ISODate): DayPlan {
	const shift = (guardId: string, start: string, end: string) => ({
		id: `shift-${guardId}`,
		guardId,
		start,
		end
	});
	return {
		date,
		open: '10:00',
		close: '19:00',
		schoolDay: false,
		shifts: [
			shift('g-maya', '10:00', '18:00'),
			shift('g-jordan', '10:00', '16:00'),
			shift('g-priya', '10:00', '19:00'),
			shift('g-noah', '10:00', '19:00'),
			shift('g-leo', '10:00', '15:30'),
			shift('g-sam', '11:00', '19:00'),
			shift('g-ellie', '12:00', '18:00'),
			shift('g-ava', '13:00', '19:00'),
			shift('g-grace', '14:00', '19:00')
		],
		events: [],
		schedule: null
	};
}

export function sampleTraining(today: ISODate): TrainingSession[] {
	const all = [
		'g-maya',
		'g-jordan',
		'g-priya',
		'g-sam',
		'g-ellie',
		'g-leo',
		'g-ava',
		'g-noah',
		'g-grace'
	];
	return [
		{
			id: 'tr-1',
			date: addDays(today, -42),
			durationMin: 120,
			topics: ['Pre-season skills check', 'Emergency action plan walkthrough'],
			instructor: 'Ava Thompson',
			attendees: all,
			notes: 'All guards completed the 300 yd swim and brick retrieval.'
		},
		{
			id: 'tr-2',
			date: addDays(today, -28),
			durationMin: 60,
			topics: ['Spinal injury management', 'Backboarding in deep water'],
			instructor: 'Maya Chen',
			attendees: all.filter((id) => id !== 'g-grace'),
			notes: ''
		},
		{
			id: 'tr-3',
			date: addDays(today, -14),
			durationMin: 60,
			topics: ['CPR/AED with bag-valve mask', 'Scanning and the 10/20 protection rule'],
			instructor: 'Ava Thompson',
			attendees: all.filter((id) => id !== 'g-noah'),
			notes: 'Two unannounced vigilance drills (manikin drop) — both found within 10 s.'
		}
	];
}

export function sampleData(today: ISODate): AppData {
	return {
		schemaVersion: SCHEMA_VERSION,
		facility: sampleFacility(),
		certTypes: DEFAULT_CERT_TYPES,
		guards: sampleGuards(today),
		rules: structuredClone(DEFAULT_RULES),
		days: { [today]: sampleDay(today) },
		training: sampleTraining(today),
		settings: {
			season: `${today.slice(0, 4)} season`,
			preparedBy: 'Ava Thompson, Aquatics Manager',
			sound: true,
			demo: true
		}
	};
}

export function emptyData(today: ISODate): AppData {
	return {
		schemaVersion: SCHEMA_VERSION,
		facility: {
			name: 'My Pool',
			address: '',
			width: 40,
			height: 25,
			shapes: [
				{ id: 'shape-main', name: 'Main pool', kind: 'pool', points: rectangle(5, 5, 25, 12) }
			],
			stands: [],
			wheelOrder: [],
			closureOrder: [],
			breakRoom: { x: 35, y: 20 }
		},
		certTypes: DEFAULT_CERT_TYPES,
		guards: [],
		rules: structuredClone(DEFAULT_RULES),
		days: {
			[today]: {
				date: today,
				open: '10:00',
				close: '18:00',
				schoolDay: false,
				shifts: [],
				events: [],
				schedule: null
			}
		},
		training: [],
		settings: { season: `${today.slice(0, 4)} season`, preparedBy: '', sound: true, demo: false }
	};
}
