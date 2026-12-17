<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import IssueList from '#lib/components/IssueList.svelte';
	import PoolMap from '#lib/components/PoolMap.svelte';
	import StatTile from '#lib/components/StatTile.svelte';
	import { certStatus } from '#lib/domain/rules.ts';
	import { formatCountdown, longDate, toClock12 } from '#lib/domain/time.ts';
	import type { CellState, ID } from '#lib/domain/types.ts';
	import { positionAt, slotIndex, slotStartMinute, staffingNeed } from '#lib/solver/analysis.ts';
	import { clock } from '#lib/state/clock.svelte.ts';
	import { store } from '#lib/state/store.svelte.ts';
	import { firstName } from '#lib/ui/colors.ts';

	onMount(() => clock.start());

	const today = $derived(clock.date);
	const day = $derived(store.data.days[today]);
	const schedule = $derived(day?.schedule ?? null);
	const slot = $derived(schedule ? slotIndex(schedule, clock.minute) : -1);
	const live = $derived(!!schedule && slot >= 0 && slot < schedule.slotCount);

	const labels = $derived.by(() => {
		if (!schedule || !live) return undefined;
		const out: Record<ID, string | null> = {};
		schedule.standIds.forEach((id, i) => {
			const g = schedule.grid[slot][i];
			out[id] = g ? firstName(store.guardName(g)) : null;
		});
		return out;
	});
	const states = $derived.by(() => {
		if (!schedule || !live) return undefined;
		const out: Record<ID, CellState> = {};
		schedule.standIds.forEach((id, i) => (out[id] = schedule.cells[slot][i]));
		return out;
	});

	const secondsToNext = $derived(
		schedule && live ? (slotStartMinute(schedule, slot + 1) - clock.minute) * 60 : 0
	);

	const rosterCount = $derived(day ? new Set(day.shifts.map((s) => s.guardId)).size : 0);
	const need = $derived(staffingNeed(store.data.rules, store.facility.stands.length));

	const certWatch = $derived(
		store.guards
			.filter((g) => g.active)
			.flatMap((g) =>
				g.certs
					.map((c) => ({ guard: g, cert: c, status: certStatus(g, c.certId, today) }))
					.filter((x) => x.status === 'expired' || x.status === 'expiring')
			)
	);

	const setup = $derived([
		{ done: store.facility.shapes.length > 0, label: 'Draw the pool', href: resolve('/facility') },
		{
			done: store.facility.stands.length > 0,
			label: 'Place lifeguard stands and mark certifications',
			href: resolve('/facility')
		},
		{
			done: store.guards.length > 0,
			label: 'Add guards and their certifications',
			href: resolve('/guards')
		},
		{ done: (day?.shifts.length ?? 0) > 0, label: "Enter today's shifts", href: resolve('/plan') },
		{ done: !!schedule, label: 'Build the rotation wheel', href: resolve('/plan') }
	]);
	const setupDone = $derived(setup.every((s) => s.done));

	function buildToday() {
		store.date = today;
		store.buildPlan(today);
	}
</script>

<div class="page">
	<header class="page-head">
		<div>
			<div class="eyebrow">Today</div>
			<h1>{longDate(today)}</h1>
			<p>
				{#if schedule}
					Rotation revision {schedule.revision} · {store.facility.stands.length} stands ·
					{rosterCount} guards on the roster
				{:else}
					No rotation built for today yet.
				{/if}
			</p>
		</div>
		<div class="row">
			{#if schedule}
				<button class="btn" type="button" onclick={() => goto(resolve('/plan'))}>
					<Icon name="plan" size={18} /> View plan
				</button>
				<a class="btn primary large" href={resolve('/deck')}>
					<Icon name="deck" size={20} /> Open deck mode
				</a>
			{:else}
				<button
					class="btn primary large"
					type="button"
					disabled={rosterCount === 0 || store.facility.stands.length === 0}
					onclick={buildToday}
				>
					<Icon name="wheel" size={20} /> Build today's rotation
				</button>
			{/if}
		</div>
	</header>

	<section class="grid-4">
		<StatTile
			label="Coverage today"
			value={schedule ? `${Math.round(schedule.metrics.coveragePct)}%` : '—'}
			detail={schedule
				? schedule.metrics.uncoveredCells === 0
					? 'Every open stand covered'
					: `${schedule.metrics.uncoveredCells} stand-rotations need a closure`
				: 'Build the rotation'}
			icon="shield"
			tone={schedule ? (schedule.metrics.uncoveredCells === 0 ? 'good' : 'critical') : 'default'}
		/>
		<StatTile
			label="Longest watch"
			value={schedule ? `${schedule.metrics.maxContinuousMin} min` : '—'}
			detail="Limit {store.data.rules.maxContinuousMin} min continuous surveillance"
			icon="clock"
			tone={schedule && schedule.metrics.maxContinuousMin <= store.data.rules.maxContinuousMin
				? 'good'
				: 'default'}
		/>
		<StatTile
			label="Guards on roster"
			value={String(rosterCount)}
			detail="{need.guardsNeeded === Infinity ? '—' : need.guardsNeeded} needed to keep all {store
				.facility.stands.length} stands open"
			icon="users"
			tone={rosterCount >= need.guardsNeeded ? 'default' : 'warning'}
		/>
		<StatTile
			label="Certifications"
			value={certWatch.length === 0 ? 'All current' : `${certWatch.length} to renew`}
			detail="Expired or expiring within 30 days"
			icon="training"
			tone={certWatch.some((c) => c.status === 'expired')
				? 'critical'
				: certWatch.length
					? 'warning'
					: 'good'}
		/>
	</section>

	<section class="grid-2 main">
		<div class="card flush map-card">
			<div class="card-head pad">
				<div>
					<h2>{live ? 'On the stands now' : 'Pool and stands'}</h2>
					<p>
						{#if live && schedule}
							Next rotation at {toClock12(slotStartMinute(schedule, slot + 1))} · in
							<span class="tabular">{formatCountdown(secondsToNext)}</span>
						{:else if schedule}
							Outside today's operating hours ({day?.open}–{day?.close}).
						{:else}
							{store.facility.stands.length} stands drawn on {store.facility.name}.
						{/if}
					</p>
				</div>
				<a class="btn small" href={resolve('/facility')}>Edit</a>
			</div>
			<div class="map" style="--ratio: {store.facility.width + 3} / {store.facility.height + 3}">
				<PoolMap
					facility={store.facility}
					{labels}
					{states}
					title="Pool map with current assignments"
				/>
			</div>
		</div>

		<div class="stack">
			{#if !setupDone}
				<div class="card">
					<div class="card-head"><h2>Get set up</h2></div>
					<ol class="setup">
						{#each setup as item, i (i)}
							<li class:done={item.done}>
								<span class="tick">
									{#if item.done}<Icon name="check" size={14} stroke={3} />{:else}{i + 1}{/if}
								</span>
								<a href={item.href}>{item.label}</a>
							</li>
						{/each}
					</ol>
				</div>
			{/if}
			<div class="card">
				<div class="card-head">
					<div>
						<h2>Needs attention</h2>
						<p>Closures, rule adjustments and certification notices for today.</p>
					</div>
				</div>
				<IssueList
					issues={schedule?.issues ?? []}
					limit={5}
					empty={schedule
						? 'No issues — the plan meets every rule.'
						: 'Build the rotation to check it against the rules.'}
				/>
			</div>
			{#if certWatch.length > 0}
				<div class="card">
					<div class="card-head"><h2>Certification watch</h2></div>
					<ul class="certs">
						{#each certWatch as item, i (i)}
							<li>
								<span class="badge {item.status === 'expired' ? 'critical' : 'warning'}">
									{item.status}
								</span>
								<span><strong>{item.guard.name}</strong> — {store.certName(item.cert.certId)}</span>
								<span class="muted small tabular">{item.cert.expires}</span>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
			{#if live && schedule}
				<div class="card">
					<div class="card-head"><h2>Relief and breaks now</h2></div>
					<div class="row">
						{#each Object.keys(schedule.status) as id (id)}
							{@const pos = positionAt(schedule, id, slot)}
							{#if pos.kind === 'relief' || pos.kind === 'break'}
								<span class="badge {pos.kind === 'break' ? 'warning' : 'water'}">
									{store.guardName(id)} · {pos.kind === 'break' ? 'break' : 'relief'}
								</span>
							{/if}
						{/each}
					</div>
				</div>
			{/if}
		</div>
	</section>
</div>

<style>
	.main {
		grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
		align-items: start;
	}
	@media (max-width: 980px) {
		.main {
			grid-template-columns: 1fr;
		}
	}
	.pad {
		padding: 18px 20px 0;
	}
	.map {
		aspect-ratio: var(--ratio, 50 / 34);
		padding: 6px 12px 14px;
	}
	.stack {
		display: grid;
		gap: 18px;
	}
	.setup {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 8px;
	}
	.setup li {
		display: flex;
		align-items: center;
		gap: 10px;
		font-weight: 600;
	}
	.setup .tick {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		font-size: 0.78rem;
		color: var(--muted);
	}
	.setup li.done .tick {
		background: var(--good);
		border-color: var(--good);
		color: #fff;
	}
	.setup li.done a {
		color: var(--muted);
		text-decoration: line-through;
	}
	.certs {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 8px;
	}
	.certs li {
		display: grid;
		grid-template-columns: auto 1fr auto;
		gap: 10px;
		align-items: center;
		font-size: 0.9rem;
	}
</style>
