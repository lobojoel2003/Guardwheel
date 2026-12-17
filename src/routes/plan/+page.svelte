<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import IssueList from '#lib/components/IssueList.svelte';
	import PoolMap from '#lib/components/PoolMap.svelte';
	import StatTile from '#lib/components/StatTile.svelte';
	import Timeline from '#lib/components/Timeline.svelte';
	import Wheel, { type WheelSector } from '#lib/components/Wheel.svelte';
	import { newId } from '#lib/domain/ids.ts';
	import { certStatus, minorTierFor } from '#lib/domain/rules.ts';
	import {
		addDays,
		ageOn,
		formatDuration,
		isoDate,
		longDate,
		toClock,
		toMinutes
	} from '#lib/domain/time.ts';
	import type { CellState, ID } from '#lib/domain/types.ts';
	import { positionAt, slotIndex, staffingNeed } from '#lib/solver/analysis.ts';
	import { clock } from '#lib/state/clock.svelte.ts';
	import { store } from '#lib/state/store.svelte.ts';
	import { firstName } from '#lib/ui/colors.ts';

	onMount(() => clock.start());

	$effect.pre(() => {
		if (!store.hasDay(store.date)) store.ensureDay(store.date);
	});

	const day = $derived(store.data.days[store.date]);
	const schedule = $derived(day?.schedule ?? null);
	const stale = $derived(store.isStale(store.date));
	let mode = $state<'guards' | 'stands'>('guards');
	let selected = $state<number | null>(null);
	let busy = $state(false);

	const isToday = $derived(store.date === clock.date);
	const nowSlot = $derived(schedule && isToday ? slotIndex(schedule, clock.minute) : -1);
	const slot = $derived(
		schedule
			? Math.min(schedule.slotCount - 1, Math.max(0, selected ?? (nowSlot >= 0 ? nowSlot : 0)))
			: 0
	);

	const activeGuards = $derived(store.guards.filter((g) => g.active));
	const onRoster = $derived(new Set(day?.shifts.map((s) => s.guardId) ?? []));
	const need = $derived(staffingNeed(store.data.rules, store.facility.stands.length));

	function addShift(guardId?: ID) {
		if (!day) return;
		const id = guardId ?? activeGuards.find((g) => !onRoster.has(g.id))?.id ?? activeGuards[0]?.id;
		if (!id) return;
		day.shifts.push({ id: newId('shift'), guardId: id, start: day.open, end: day.close });
	}

	function addAll() {
		for (const g of activeGuards) if (!onRoster.has(g.id)) addShift(g.id);
	}

	function build() {
		busy = true;
		// Let the button repaint before the solver runs.
		requestAnimationFrame(() => {
			try {
				store.buildPlan(store.date);
				selected = null;
			} finally {
				busy = false;
			}
		});
	}

	function shiftHours(start: string, end: string) {
		const m = toMinutes(end) - toMinutes(start);
		return Number.isFinite(m) && m > 0 ? formatDuration(m) : '—';
	}

	const sectors = $derived.by((): WheelSector[] => {
		if (!schedule) return [];
		return schedule.standIds.map((id, i) => {
			const stand = store.stand(id);
			const g = schedule.grid[slot][i];
			const next = slot + 1 < schedule.slotCount ? schedule.grid[slot + 1][i] : null;
			return {
				id,
				code: stand?.code ?? '?',
				name: stand?.name ?? id,
				color: store.standColor(id),
				ink: store.standInk(id),
				guard: g ? firstName(store.guardName(g)) : null,
				next: next ? firstName(store.guardName(next)) : null,
				state: schedule.cells[slot][i]
			};
		});
	});
	const relief = $derived(
		schedule
			? Object.keys(schedule.status)
					.filter((id) => positionAt(schedule, id, slot).kind === 'relief')
					.map((id) => firstName(store.guardName(id)))
			: []
	);
	const labels = $derived.by(() => {
		const out: Record<ID, string | null> = {};
		if (schedule)
			schedule.standIds.forEach(
				(id, i) =>
					(out[id] = schedule.grid[slot][i]
						? firstName(store.guardName(schedule.grid[slot][i]))
						: null)
			);
		return out;
	});
	const states = $derived.by(() => {
		const out: Record<ID, CellState> = {};
		if (schedule) schedule.standIds.forEach((id, i) => (out[id] = schedule.cells[slot][i]));
		return out;
	});
</script>

<div class="page">
	<header class="page-head">
		<div>
			<div class="eyebrow">Rotation plan</div>
			<h1>{longDate(store.date)}</h1>
			<p>
				Enter who is working, then let Guardwheel solve the wheel against certifications, the {store
					.data.rules.maxContinuousMin}-minute limit, breaks and minor work-hour rules.
			</p>
		</div>
		<div class="row">
			<button
				class="icon-btn"
				type="button"
				aria-label="Previous day"
				onclick={() => (store.date = addDays(store.date, -1))}
			>
				<Icon name="chevronLeft" />
			</button>
			<input
				class="input date"
				type="date"
				aria-label="Plan date"
				value={store.date}
				onchange={(e) => e.currentTarget.value && (store.date = e.currentTarget.value)}
			/>
			<button
				class="icon-btn"
				type="button"
				aria-label="Next day"
				onclick={() => (store.date = addDays(store.date, 1))}
			>
				<Icon name="chevronRight" />
			</button>
			<button
				class="btn small"
				type="button"
				disabled={isToday}
				onclick={() => (store.date = isoDate(new Date()))}
			>
				Today
			</button>
		</div>
	</header>

	{#if day}
		<section class="card">
			<div class="card-head">
				<div>
					<h2>Hours and roster</h2>
					<p>
						{store.facility.stands.length} stands need about
						<strong>{need.guardsNeeded === Infinity ? '—' : need.guardsNeeded} guards</strong>
						at a {store.data.rules.intervalMin}-minute rotation ({need.maxRunSlots} stands on, {need.reliefSlots}
						off). {onRoster.size} on the roster.
					</p>
				</div>
				<div class="row">
					<button
						class="btn small"
						type="button"
						onclick={addAll}
						disabled={activeGuards.every((g) => onRoster.has(g.id))}
					>
						<Icon name="users" size={16} /> Add everyone
					</button>
					<button
						class="btn small"
						type="button"
						onclick={() => addShift()}
						disabled={activeGuards.length === 0}
					>
						<Icon name="plus" size={16} /> Add shift
					</button>
				</div>
			</div>
			<div class="hours">
				<label class="field">
					<span>Opens</span><input class="input" type="time" bind:value={day.open} />
				</label>
				<label class="field">
					<span>Closes</span><input class="input" type="time" bind:value={day.close} />
				</label>
				<label class="check school">
					<input type="checkbox" bind:checked={day.schoolDay} /> School day (stricter hours for under-16s)
				</label>
			</div>

			{#if activeGuards.length === 0}
				<div class="empty">
					<h3>No guards yet</h3>
					<p>Add your staff and their certifications first.</p>
					<a class="btn" href={resolve('/guards')}>Add guards</a>
				</div>
			{:else if day.shifts.length === 0}
				<div class="empty">
					<h3>Nobody is scheduled</h3>
					<p>Add shifts for the guards working on this day.</p>
				</div>
			{:else}
				<div class="table-wrap">
					<table class="table shifts">
						<thead>
							<tr>
								<th>Guard</th>
								<th>Start</th>
								<th>End</th>
								<th>Length</th>
								<th>Certifications</th>
								<th><span class="sr-only">Remove</span></th>
							</tr>
						</thead>
						<tbody>
							{#each day.shifts as shift, i (shift.id)}
								{@const guard = store.guard(shift.guardId)}
								{@const tier = guard ? minorTierFor(guard, store.date, store.data.rules) : null}
								<tr>
									<td>
										<div class="row nowrap">
											<select class="select" aria-label="Guard" bind:value={shift.guardId}>
												{#each activeGuards as g (g.id)}
													<option value={g.id}>{g.name}</option>
												{/each}
											</select>
											{#if tier && guard?.birthDate}
												<span class="badge serious" title={tier.label}>
													Age {ageOn(guard.birthDate, store.date)}
												</span>
											{/if}
										</div>
									</td>
									<td>
										<input
											class="input time"
											type="time"
											aria-label="Start"
											bind:value={shift.start}
										/>
									</td>
									<td>
										<input class="input time" type="time" aria-label="End" bind:value={shift.end} />
									</td>
									<td class="tabular muted">{shiftHours(shift.start, shift.end)}</td>
									<td>
										<div class="row">
											{#each guard?.certs ?? [] as c (c.certId)}
												{@const st = guard ? certStatus(guard, c.certId, store.date) : 'missing'}
												<span
													class="badge {st === 'expired'
														? 'critical'
														: st === 'expiring'
															? 'warning'
															: 'water'}"
													title={store.certName(c.certId)}
												>
													{store.data.certTypes.find((t) => t.id === c.certId)?.short ?? c.certId}
												</span>
											{/each}
										</div>
									</td>
									<td>
										<button
											class="icon-btn"
											type="button"
											aria-label="Remove shift"
											onclick={() => day.shifts.splice(i, 1)}
										>
											<Icon name="trash" size={18} />
										</button>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}

			<div class="build-row">
				{#if schedule}
					<span class="muted small">
						Revision {schedule.revision} built {new Date(schedule.generatedAt).toLocaleTimeString(
							[],
							{ hour: 'numeric', minute: '2-digit' }
						)}
						in {schedule.metrics.solveMs} ms{#if day.events.length}, with {day.events.length} staffing
							change{day.events.length === 1 ? '' : 's'}{/if}.
					</span>
					{#if stale}<span class="badge warning">Inputs changed — rebuild</span>{/if}
				{/if}
				<span class="spacer"></span>
				<button
					class="btn primary large"
					type="button"
					onclick={build}
					disabled={busy || day.shifts.length === 0 || store.facility.stands.length === 0}
					data-testid="build"
				>
					<Icon name="wheel" size={20} />
					{busy ? 'Solving…' : schedule ? 'Rebuild rotation' : 'Build rotation'}
				</button>
			</div>
		</section>

		{#if schedule}
			<section class="grid-4">
				<StatTile
					label="Coverage"
					value="{Math.round(schedule.metrics.coveragePct)}%"
					detail={schedule.metrics.uncoveredCells === 0
						? 'All open stands covered'
						: `${schedule.metrics.uncoveredCells} stand-rotations to close`}
					icon="shield"
					tone={schedule.metrics.uncoveredCells === 0 ? 'good' : 'critical'}
				/>
				<StatTile
					label="Longest continuous watch"
					value="{schedule.metrics.maxContinuousMin} min"
					detail="Limit {store.data.rules.maxContinuousMin} min, relief ≥ {store.data.rules
						.minReliefMin} min"
					icon="clock"
					tone="good"
				/>
				<StatTile
					label="Rotations"
					value={String(schedule.metrics.rotations)}
					detail="Stand changes across the day"
					icon="wheel"
				/>
				<StatTile
					label="Rotation interval"
					value="{schedule.intervalMin} min"
					detail="{schedule.slotCount} rotations from {toClock(schedule.start)}"
					icon="refresh"
				/>
			</section>

			<section class="grid-2 viz">
				<div class="card wheel-card">
					<div class="card-head">
						<div>
							<h2>Wheel at {toClock(schedule.start + slot * schedule.intervalMin)}</h2>
							<p>Pick a time on the timeline to see who is where. Arrows show the next push.</p>
						</div>
						<div class="row">
							<button
								class="icon-btn"
								type="button"
								aria-label="Previous rotation"
								disabled={slot <= 0}
								onclick={() => (selected = slot - 1)}
							>
								<Icon name="chevronLeft" />
							</button>
							<button
								class="icon-btn"
								type="button"
								aria-label="Next rotation"
								disabled={slot >= schedule.slotCount - 1}
								onclick={() => (selected = slot + 1)}
							>
								<Icon name="chevronRight" />
							</button>
						</div>
					</div>
					<div class="wheel-wrap">
						<Wheel
							{sectors}
							{relief}
							size={400}
							label="Rotation wheel at {toClock(schedule.start + slot * schedule.intervalMin)}"
						>
							<div class="hub">
								<span class="hub-time tabular">
									{toClock(schedule.start + slot * schedule.intervalMin)}
								</span>
								<span class="hub-sub">rotation {slot + 1} of {schedule.slotCount}</span>
							</div>
						</Wheel>
					</div>
				</div>
				<div class="card flush">
					<div class="card-head pad">
						<div>
							<h2>Deck view</h2>
							<p>Zones tinted by stand; hatched red means close the zone.</p>
						</div>
					</div>
					<div
						class="map"
						style="--ratio: {store.facility.width + 3} / {store.facility.height + 3}"
					>
						<PoolMap facility={store.facility} {labels} {states} />
					</div>
				</div>
			</section>

			<section class="card">
				<div class="card-head">
					<div>
						<h2>Timeline</h2>
						<p>
							Each cell is one {schedule.intervalMin}-minute rotation. Letters are stand codes; B is
							a meal break.
						</p>
					</div>
					<div class="seg" role="tablist" aria-label="Timeline view">
						<button
							type="button"
							role="tab"
							aria-selected={mode === 'guards'}
							class:on={mode === 'guards'}
							onclick={() => (mode = 'guards')}
						>
							By guard
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={mode === 'stands'}
							class:on={mode === 'stands'}
							onclick={() => (mode = 'stands')}
						>
							By stand
						</button>
					</div>
				</div>
				<Timeline
					{schedule}
					{mode}
					guards={store.guards}
					stands={store.facility.stands}
					colorOf={(id) => store.standColor(id)}
					inkOf={(id) => store.standInk(id)}
					nowMinute={isToday ? clock.minute : null}
					selectedSlot={slot}
					onselectslot={(t) => (selected = t)}
				/>
				<div class="legend">
					{#each store.facility.stands as stand (stand.id)}
						<span class="row nowrap">
							<span
								class="chip"
								style="background:{store.standColor(stand.id)};color:{store.standInk(stand.id)}"
							>
								{stand.code}
							</span>{stand.name}
						</span>
					{/each}
					<span class="row nowrap"><span class="swatch relief"></span>Relief</span>
					<span class="row nowrap"><span class="swatch break"></span>Meal break</span>
					<span class="row nowrap"><span class="swatch gap"></span>Close zone</span>
				</div>
			</section>

			<section class="grid-2">
				<div class="card">
					<div class="card-head"><h2>Checks and closures</h2></div>
					<IssueList issues={schedule.issues} />
				</div>
				<div class="card">
					<div class="card-head">
						<div>
							<h2>Staffing changes</h2>
							<p>Logged from the deck; the wheel was rebuilt after each.</p>
						</div>
						<a class="btn small" href={resolve('/deck')}>
							<Icon name="deck" size={16} /> Deck mode
						</a>
					</div>
					{#if day.events.length === 0}
						<p class="muted small">No changes logged for this day.</p>
					{:else}
						<ul class="events">
							{#each day.events as event (event.id)}
								<li>
									<span class="tabular strong">{toClock(event.at)}</span>
									<span>
										{#if event.kind === 'leave'}{store.guardName(event.guardId)} went home
										{:else if event.kind === 'arrive'}{store.guardName(event.guardId)} came in
										{:else if event.kind === 'close'}{store.standName(event.standId)} closed
										{:else}{store.standName(event.standId)} reopened{/if}
										{#if event.note}<span class="muted">— {event.note}</span>{/if}
									</span>
									<button
										class="icon-btn"
										type="button"
										aria-label="Remove change"
										onclick={() => day.events.splice(day.events.indexOf(event), 1)}
									>
										<Icon name="x" size={16} />
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</section>
		{/if}
	{/if}
</div>

<style>
	.date {
		width: 160px;
	}
	.hours {
		display: flex;
		gap: 14px;
		align-items: flex-end;
		flex-wrap: wrap;
		margin-bottom: 16px;
	}
	.hours .field {
		width: 140px;
	}
	.school {
		padding-bottom: 9px;
	}
	.shifts .select {
		min-width: 180px;
	}
	.shifts .time {
		width: 136px;
	}
	.nowrap {
		flex-wrap: nowrap;
	}
	.build-row {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-top: 16px;
		padding-top: 16px;
		border-top: 1px solid var(--line);
		flex-wrap: wrap;
	}
	.viz {
		align-items: start;
	}
	.wheel-wrap {
		display: grid;
		place-items: center;
		padding: 4px 0 8px;
	}
	.hub {
		display: grid;
		gap: 2px;
	}
	.hub-time {
		font-size: 2rem;
		font-weight: 800;
		letter-spacing: -0.02em;
	}
	.hub-sub {
		font-size: 0.78rem;
		color: var(--muted);
	}
	.pad {
		padding: 18px 20px 0;
	}
	.map {
		aspect-ratio: var(--ratio, 50 / 34);
		padding: 6px 12px 14px;
	}
	.seg {
		display: inline-flex;
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: 10px;
		padding: 3px;
	}
	.seg button {
		border: none;
		background: transparent;
		padding: 6px 12px;
		border-radius: 7px;
		font-weight: 600;
		font-size: 0.85rem;
		cursor: pointer;
		color: var(--ink-2);
	}
	.seg button.on {
		background: var(--surface);
		box-shadow: var(--shadow-sm);
		color: var(--ink);
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		margin-top: 14px;
		font-size: 0.82rem;
		color: var(--ink-2);
	}
	.swatch {
		width: 22px;
		height: 16px;
		border-radius: 4px;
		display: inline-block;
	}
	.swatch.relief {
		background: #e9f0f3;
	}
	.swatch.break {
		background: repeating-linear-gradient(135deg, #fff3d6 0 4px, #f8e2a9 4px 6px);
	}
	.swatch.gap {
		background: repeating-linear-gradient(45deg, #fbe9e9 0 4px, #dc3c3d 4px 7px);
	}
	.events {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 6px;
	}
	.events li {
		display: grid;
		grid-template-columns: 56px 1fr auto;
		gap: 8px;
		align-items: center;
		font-size: 0.9rem;
	}
	.strong {
		font-weight: 700;
	}
</style>
