import { buildInfo } from '../build-info.ts';
import { certStatus, describeTier, isMinor } from '../domain/rules.ts';
import { formatDuration, longDate, shortDate, toClock } from '../domain/time.ts';
import { trainingByGuard, trainingTotals } from '../domain/training.ts';
import type { AppData, ISODate, Schedule, StaffingEvent } from '../domain/types.ts';
import { auditSchedule, slotStartMinute, staffingNeed } from '../solver/analysis.ts';
import { closureRanks, wheelStands } from '../solver/context.ts';
import { standColor, standInk } from '../ui/colors.ts';
import { INK, LETTER_LANDSCAPE, MUTED, PdfWriter, clean, hex, type CellInput } from './writer.ts';

function certNames(data: AppData, ids: string[]): string {
	return ids.map((id) => data.certTypes.find((c) => c.id === id)?.name ?? id).join(', ') || 'None';
}

function shortName(name: string): string {
	const parts = name.trim().split(/\s+/);
	return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : name;
}

function describeEvent(data: AppData, e: StaffingEvent): string {
	const guard = data.guards.find((g) => g.id === e.guardId)?.name ?? 'A guard';
	const stand = data.facility.stands.find((s) => s.id === e.standId)?.name ?? 'A zone';
	switch (e.kind) {
		case 'leave':
			return `${guard} left early`;
		case 'arrive':
			return `${guard} arrived${e.until !== undefined ? ` (until ${toClock(e.until)})` : ''}`;
		case 'close':
			return `${stand} closed`;
		default:
			return `${stand} reopened`;
	}
}

function footer(data: AppData): string {
	return `${data.facility.name} · Guardwheel ${buildInfo.label}`;
}

function cover(
	w: PdfWriter,
	data: AppData,
	title: string,
	subtitle: string,
	generated: ISODate
): void {
	w.logo(w.margin, w.y + 4, 40);
	w.page.drawText(clean('GUARDWHEEL'), {
		x: w.margin + 50,
		y: w.y - 22,
		size: 9,
		font: w.bold,
		color: MUTED
	});
	w.y -= 56;
	w.heading(title, 1);
	w.text(subtitle, { size: 12, color: MUTED });
	w.space(10);
	w.keyValues([
		['Facility', data.facility.name],
		...(data.facility.address ? [['Address', data.facility.address] as [string, string]] : []),
		['Season', data.settings.season],
		['Prepared by', data.settings.preparedBy || '—'],
		['Generated', longDate(generated)]
	]);
}

export interface WrittenPlanOptions {
	/** Representative day whose rotation is printed as the sample schedule. */
	sampleDate?: ISODate | null;
	today: ISODate;
}

/** The written lifeguard staffing and rotation plan a health department asks for. */
export async function buildWrittenPlan(
	data: AppData,
	options: WrittenPlanOptions
): Promise<Uint8Array> {
	const { facility, rules } = data;
	const w = await PdfWriter.create({
		title: `${facility.name} — Lifeguard Staffing & Rotation Plan`,
		footer: footer(data)
	});
	cover(
		w,
		data,
		'Lifeguard Staffing & Rotation Plan',
		`Written plan for ${facility.name}`,
		options.today
	);
	w.keyValues([['Standard', rules.jurisdiction]]);

	const stands = wheelStands(facility);
	const ranks = closureRanks(facility, stands);
	const need = staffingNeed(rules, stands.length);

	w.heading('1. Purpose');
	w.paragraph(
		`This plan documents the zones of patron surveillance, lifeguard stations, rotation procedures and staffing levels at ${facility.name}. It is kept on site, reviewed with every lifeguard during pre-season training and updated whenever stations, zones or staffing rules change.`
	);

	w.heading('2. Facility diagram and zones of patron surveillance');
	w.paragraph(
		'Each station is marked with its letter. Dashed outlines show the zone each lifeguard is responsible for scanning.'
	);
	w.facility(facility, 290);
	w.table(
		[
			{ header: 'Station', width: 2.2 },
			{ header: 'Required certifications', width: 2.6 },
			{ header: 'Hours', width: 1.3 },
			{ header: 'Closes', width: 0.9, align: 'center' },
			{ header: 'Notes', width: 3 }
		],
		stands.map((s) => {
			const index = facility.stands.indexOf(s);
			return [
				{ text: `${s.code}  ${s.name}`, bold: true },
				certNames(data, s.requiredCerts),
				s.openFrom || s.openUntil ? `${s.openFrom ?? 'open'}–${s.openUntil ?? 'close'}` : 'All day',
				{ text: String((ranks.get(s.id) ?? 0) + 1), color: index >= 0 ? '#0b2a3c' : undefined },
				s.notes || '—'
			];
		})
	);

	w.heading('3. Rotation procedures');
	const order = stands.map((s) => `${s.code} ${s.name}`).join(' -> ');
	w.bullets([
		`Lifeguards rotate every ${rules.intervalMin} minutes, pushing forward one station in this order: ${order} -> relief.`,
		`No lifeguard conducts patron surveillance for more than ${rules.maxContinuousMin} continuous minutes. A break of at least ${rules.minReliefMin} minutes off surveillance counts as relief; a shorter break does not reset the clock.`,
		'The relieving lifeguard walks to the station, scans the zone, and takes over only after both guards confirm the hand-off ("I have the zone"). A zone is never left unwatched during a rotation.',
		'The relieved lifeguard reports anything unusual in the zone, then moves to the next station or to relief as shown on the deck tablet.',
		'Only lifeguards holding every certification listed for a station may take it. Certifications are checked against their expiry date each day.',
		rules.adultBreak.enabled
			? `Adults receive a ${rules.adultBreak.durationMin}-minute meal break on shifts longer than ${formatDuration(rules.adultBreak.afterMin)}, placed where the deck can best spare a guard.`
			: 'Adult meal breaks are scheduled by the head guard.',
		...rules.minorTiers.map((t) => `Minor lifeguards (${t.label}): ${describeTier(t)}.`)
	]);

	w.heading('4. Staffing levels');
	w.paragraph(
		`With a ${rules.intervalMin}-minute rotation and a ${rules.maxContinuousMin}-minute limit, each lifeguard can staff ${need.maxRunSlots} stations in a row before ${need.reliefSlots} rotation of relief, so roughly ${Math.round(need.utilisation * 100)}% of a lifeguard's time can be spent on a stand. The minimum number of lifeguards on duty is therefore:`
	);
	w.table(
		[
			{ header: 'Stations open', width: 1, align: 'center' },
			{ header: 'Lifeguards on duty (minimum)', width: 1.6, align: 'center' },
			{ header: 'Stations that close first if short-staffed', width: 3 }
		],
		Array.from({ length: stands.length }, (_, k) => {
			const open = stands.length - k;
			const closed = [...stands]
				.sort((a, b) => (ranks.get(a.id) ?? 0) - (ranks.get(b.id) ?? 0))
				.slice(0, k)
				.map((s) => `${s.code} ${s.name}`);
			return [
				String(open),
				String(staffingNeed(rules, open).guardsNeeded),
				closed.length ? closed.join(', ') : '—'
			];
		})
	);
	w.heading('Closure order', 3);
	w.paragraph(
		'If there are not enough rested, certified lifeguards to cover every station, zones close in this order (the last stays open longest). Patrons are cleared from a zone before its lifeguard leaves the station.'
	);
	w.numbered(
		[...stands]
			.sort((a, b) => (ranks.get(a.id) ?? 0) - (ranks.get(b.id) ?? 0))
			.map(
				(s, i, all) =>
					`${s.code} ${s.name}${i === 0 ? ' (closes first)' : i === all.length - 1 ? ' (stays open longest)' : ''}`
			)
	);

	w.heading('5. When staffing changes');
	w.bullets([
		'When a lifeguard leaves early, arrives, or a zone must close (weather, contamination, maintenance), the head guard records it on the deck tablet.',
		'Guardwheel rebuilds the rest of the day from the current rotation, keeping guards who are already on a stand in place where possible, and shows the new wheel before it is applied.',
		'If the rebuilt wheel cannot cover every open station, the tablet names the zone to close and for how long; the head guard closes it and may call in an additional lifeguard.',
		'Every change is logged with the time and a note (Appendix B).'
	]);

	w.heading('6. Lifeguard roster and certifications');
	const activeGuards = data.guards.filter((g) => g.active);
	w.table(
		[
			{ header: 'Lifeguard', width: 2 },
			{ header: 'Certifications', width: 3.2 },
			{ header: 'Next expiry', width: 1.4 },
			{ header: 'Under 18', width: 0.9, align: 'center' }
		],
		activeGuards.map((g) => {
			const expiries = g.certs
				.map((c) => c.expires)
				.filter((d): d is string => !!d)
				.sort();
			const flagged = g.certs.some((c) => certStatus(g, c.certId, options.today) === 'expired');
			return [
				{ text: g.name, bold: true },
				g.certs
					.map((c) => data.certTypes.find((t) => t.id === c.certId)?.short ?? c.certId)
					.join(', ') || '—',
				{
					text: expiries[0] ? shortDate(expiries[0]) + (flagged ? ' (expired)' : '') : 'n/a',
					color: flagged ? '#9b1c1d' : undefined
				},
				isMinor(g, options.today) ? 'Yes' : '—'
			];
		})
	);

	const sampleDate = options.sampleDate ?? null;
	const sampleDay = sampleDate ? data.days[sampleDate] : undefined;
	if (sampleDay?.schedule) {
		w.newPage();
		w.heading(`Appendix A. Rotation for ${longDate(sampleDay.date)}`);
		const audit = auditSchedule(sampleDay.schedule, facility, data.guards, rules, sampleDay);
		w.paragraph(
			`Revision ${sampleDay.schedule.revision}, ${Math.round(sampleDay.schedule.metrics.coveragePct)}% station coverage, longest continuous surveillance ${sampleDay.schedule.metrics.maxContinuousMin} minutes. Rule check: ${audit.ok ? 'passed' : `${audit.violations.length} problem(s) found`}.`
		);
		scheduleTable(w, data, sampleDay.schedule, 8);
	}

	const events = Object.values(data.days)
		.flatMap((d) => d.events.map((e) => ({ date: d.date, e })))
		.sort((a, b) => a.date.localeCompare(b.date) || a.e.at - b.e.at);
	w.heading(
		sampleDay?.schedule ? 'Appendix B. Staffing change log' : 'Appendix A. Staffing change log'
	);
	if (events.length === 0) w.paragraph('No staffing changes were logged this season.');
	else
		w.table(
			[
				{ header: 'Date', width: 1.2 },
				{ header: 'Time', width: 0.7 },
				{ header: 'Change', width: 2.4 },
				{ header: 'Note', width: 3 }
			],
			events.map(({ date, e }) => [
				shortDate(date),
				toClock(e.at),
				describeEvent(data, e),
				e.note || '—'
			])
		);

	w.heading('Review and approval');
	w.paragraph(
		'This plan has been reviewed with all lifeguards and is posted at the lifeguard office.'
	);
	w.signatures(['Aquatics manager', 'Health department reviewer']);
	return w.finish();
}

function scheduleTable(w: PdfWriter, data: AppData, schedule: Schedule, size: number): void {
	const name = (id: string | null) =>
		id ? shortName(data.guards.find((g) => g.id === id)?.name ?? '?') : '';
	const stands = schedule.standIds.map((id) => data.facility.stands.find((s) => s.id === id));
	const rows: CellInput[][] = [];
	for (let t = 0; t < schedule.slotCount; t++) {
		const relief = Object.entries(schedule.status)
			.filter(([, st]) => st[t] === 'relief')
			.map(([id]) => name(id));
		const brk = Object.entries(schedule.status)
			.filter(([, st]) => st[t] === 'break')
			.map(([id]) => name(id));
		rows.push([
			{ text: toClock(slotStartMinute(schedule, t)), bold: true },
			...schedule.standIds.map((_, i) => {
				const cell = schedule.cells[t][i];
				if (cell === 'closed') return { text: 'closed', color: '#8ea2ad' };
				if (cell === 'uncovered')
					return { text: 'CLOSE ZONE', bold: true, color: '#9b1c1d', fill: '#fbe9e9' };
				return name(schedule.grid[t][i]);
			}),
			{
				text:
					relief.join(', ') +
					(brk.length ? `${relief.length ? '; ' : ''}break: ${brk.join(', ')}` : ''),
				color: '#35505f'
			}
		]);
	}
	w.table(
		[
			{ header: 'Time', width: 0.8 },
			...stands.map((s) => ({ header: s ? `${s.code} ${s.name}` : '?', width: 1.15 })),
			{ header: 'Relief / break', width: 2 }
		],
		rows,
		{ size }
	);
}

/** Landscape rotation sheet for the deck clipboard. */
export async function buildRotationSheet(data: AppData, date: ISODate): Promise<Uint8Array> {
	const day = data.days[date];
	const w = await PdfWriter.create({
		title: `${data.facility.name} — Rotation sheet ${date}`,
		footer: footer(data),
		size: LETTER_LANDSCAPE,
		margin: 36
	});
	w.logo(w.margin, w.y + 2, 28);
	w.page.drawText(clean(`Rotation sheet · ${longDate(date)}`), {
		x: w.margin + 36,
		y: w.y - 16,
		size: 15,
		font: w.bold,
		color: INK
	});
	w.page.drawText(clean(data.facility.name), {
		x: w.margin + 36,
		y: w.y - 28,
		size: 9,
		font: w.font,
		color: MUTED
	});
	w.y -= 44;
	if (!day?.schedule) {
		w.paragraph('No rotation has been built for this day.');
		return w.finish();
	}
	const s = day.schedule;
	w.text(
		`Rotate every ${s.intervalMin} minutes · revision ${s.revision} · ${Math.round(s.metrics.coveragePct)}% coverage · longest watch ${s.metrics.maxContinuousMin} min`,
		{ size: 9, color: MUTED }
	);
	w.space(6);
	// Colour key for the stands.
	let x = w.margin;
	s.standIds.forEach((id) => {
		const index = data.facility.stands.findIndex((st) => st.id === id);
		const stand = data.facility.stands[index];
		if (!stand) return;
		const label = clean(`${stand.code} ${stand.name}`);
		w.page.drawCircle({ x: x + 5, y: w.y - 5, size: 5, color: hex(standColor(index)) });
		w.page.drawText(clean(stand.code), {
			x: x + 5 - w.bold.widthOfTextAtSize(clean(stand.code), 6) / 2,
			y: w.y - 7,
			size: 6,
			font: w.bold,
			color: hex(standInk(index))
		});
		w.page.drawText(label, { x: x + 13, y: w.y - 8, size: 8, font: w.font, color: INK });
		x += w.font.widthOfTextAtSize(label, 8) + 26;
	});
	w.space(18);
	scheduleTable(w, data, s, 8.5);
	if (day.events.length) {
		w.heading('Staffing changes', 3);
		w.bullets(
			day.events.map(
				(e) => `${toClock(e.at)} ${describeEvent(data, e)}${e.note ? ` — ${e.note}` : ''}`
			),
			9
		);
	}
	return w.finish();
}

/** Season-end in-service training log. */
export async function buildTrainingLog(data: AppData, today: ISODate): Promise<Uint8Array> {
	const w = await PdfWriter.create({
		title: `${data.facility.name} — In-Service Training Log`,
		footer: footer(data)
	});
	cover(
		w,
		data,
		'In-Service Training Log',
		`Lifeguard in-service training for ${data.facility.name}`,
		today
	);
	const totals = trainingTotals(data.training);
	w.keyValues([
		['Sessions', String(totals.sessions)],
		['Training time', formatDuration(totals.minutes)],
		['Guard-hours', (totals.personMinutes / 60).toFixed(1)],
		['Average attendance', `${totals.averageAttendance.toFixed(1)} lifeguards per session`]
	]);

	w.heading('Sessions');
	const sessions = [...data.training].sort((a, b) => a.date.localeCompare(b.date));
	if (sessions.length === 0) w.paragraph('No in-service sessions have been logged.');
	else
		w.table(
			[
				{ header: 'Date', width: 1.1 },
				{ header: 'Length', width: 0.8 },
				{ header: 'Topics', width: 2.6 },
				{ header: 'Instructor', width: 1.3 },
				{ header: 'Attendees', width: 3 }
			],
			sessions.map((s) => [
				{ text: shortDate(s.date), bold: true },
				formatDuration(s.durationMin),
				s.topics.join('; ') + (s.notes ? `\nNotes: ${s.notes}` : ''),
				s.instructor || '—',
				s.attendees
					.map((id) => data.guards.find((g) => g.id === id)?.name ?? 'Former guard')
					.join(', ') || '—'
			]),
			{ size: 8.5 }
		);

	w.heading('Training by lifeguard');
	w.table(
		[
			{ header: 'Lifeguard', width: 2.4 },
			{ header: 'Sessions', width: 1, align: 'center' },
			{ header: 'Hours', width: 1, align: 'center' },
			{ header: 'Last session', width: 1.4 }
		],
		trainingByGuard(
			data.training,
			data.guards.filter((g) => g.active)
		).map((r) => [
			{ text: data.guards.find((g) => g.id === r.guardId)?.name ?? r.guardId, bold: true },
			String(r.sessions),
			(r.minutes / 60).toFixed(1),
			r.lastDate ? shortDate(r.lastDate) : { text: 'None', color: '#9b1c1d' }
		])
	);
	w.signatures(['Aquatics manager', 'Training coordinator']);
	return w.finish();
}
