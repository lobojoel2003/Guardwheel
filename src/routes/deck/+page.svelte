<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import Logo from '#lib/components/Logo.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import PoolMap, { type MapArrow } from '#lib/components/PoolMap.svelte';
	import Wheel, { type WheelSector } from '#lib/components/Wheel.svelte';
	import { newId } from '#lib/domain/ids.ts';
	import { formatCountdown, longDate, toClock, toClock12, toMinutes } from '#lib/domain/time.ts';
	import type {
		CellState,
		ID,
		Point,
		Schedule,
		StaffingEvent,
		StaffingEventKind
	} from '#lib/domain/types.ts';
	import {
		closureAdvice,
		diffSchedules,
		movesAt,
		positionAt,
		slotIndex,
		slotStartMinute,
		type Position
	} from '#lib/solver/analysis.ts';
	import { clock } from '#lib/state/clock.svelte.ts';
	import { store } from '#lib/state/store.svelte.ts';
	import { chime } from '#lib/ui/chime.ts';
	import { firstName } from '#lib/ui/colors.ts';

	let view = $state<'wheel' | 'map'>('wheel');
	let flash = $state(false);
	let wakeLock: WakeLockSentinel | null = null;

	onMount(() => {
		clock.start();
		const at = page.url.searchParams.get('at');
		if (at) clock.simulate(at);
		const lock = async () => {
			try {
				wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
			} catch {
				wakeLock = null;
			}
		};
		void lock();
		const onVisible = () => document.visibilityState === 'visible' && void lock();
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			document.removeEventListener('visibilitychange', onVisible);
			void wakeLock?.release();
		};
	});

	const date = $derived(clock.date);
	const day = $derived(store.data.days[date]);
	const schedule = $derived(day?.schedule ?? null);
	const minute = $derived(clock.minute);
	const slot = $derived(schedule ? slotIndex(schedule, minute) : -1);
	const phase = $derived(
		!schedule ? 'none' : slot < 0 ? 'before' : slot >= schedule.slotCount ? 'after' : 'live'
	);
	/** Slot shown on the wheel: the current one, or the opening line-up before opening. */
	const shown = $derived(phase === 'before' ? 0 : slot);
	const nextAt = $derived(
		schedule ? (phase === 'before' ? schedule.start : slotStartMinute(schedule, slot + 1)) : 0
	);
	const secondsToNext = $derived(Math.max(0, (nextAt - minute) * 60));
	const moves = $derived(
		schedule && (phase === 'live' || phase === 'before')
			? movesAt(schedule, phase === 'before' ? 0 : slot + 1)
			: []
	);
	const advice = $derived(
		schedule && phase !== 'after'
			? closureAdvice(schedule, Math.max(0, slot), (id) => store.standName(id))
			: []
	);

	// Rotation alert when the wheel turns.
	let lastSlot = -99;
	let lastWarn = -99;
	$effect(() => {
		if (phase !== 'live') return;
		const current = slot;
		if (lastSlot !== -99 && current !== lastSlot) {
			flash = true;
			if (store.data.settings.sound) chime(2);
			setTimeout(() => (flash = false), 8000);
		}
		lastSlot = current;
	});
	$effect(() => {
		if (phase !== 'live' || secondsToNext > 60 || lastWarn === slot) return;
		lastWarn = slot;
		if (store.data.settings.sound) chime(1);
	});

	function label(p: Position): string {
		if (p.kind === 'stand') return store.standName(p.standId);
		if (p.kind === 'relief') return 'Relief';
		if (p.kind === 'break') return 'Meal break';
		return 'Off duty';
	}

	const sectors = $derived.by((): WheelSector[] => {
		if (!schedule || shown < 0 || shown >= schedule.slotCount) return [];
		return schedule.standIds.map((id, i) => {
			const g = schedule.grid[shown][i];
			const next = shown + 1 < schedule.slotCount ? schedule.grid[shown + 1][i] : null;
			return {
				id,
				code: store.stand(id)?.code ?? '?',
				name: store.standName(id),
				color: store.standColor(id),
				ink: store.standInk(id),
				guard: phase === 'before' ? null : g ? firstName(store.guardName(g)) : null,
				next:
					phase === 'before'
						? g
							? firstName(store.guardName(g))
							: null
						: next
							? firstName(store.guardName(next))
							: null,
				state: schedule.cells[shown][i]
			};
		});
	});
	const relief = $derived(
		schedule && phase === 'live'
			? Object.keys(schedule.status)
					.filter((id) => positionAt(schedule, id, slot).kind === 'relief')
					.map((id) => firstName(store.guardName(id)))
			: []
	);
	const onBreak = $derived(
		schedule && phase === 'live'
			? Object.keys(schedule.status).filter((id) => positionAt(schedule, id, slot).kind === 'break')
			: []
	);

	const mapLabels = $derived.by(() => {
		const out: Record<ID, string | null> = {};
		if (schedule && shown >= 0 && shown < schedule.slotCount) {
			schedule.standIds.forEach((id, i) => {
				const g = schedule.grid[shown][i];
				out[id] = phase === 'before' ? null : g ? firstName(store.guardName(g)) : null;
			});
		}
		return out;
	});
	const mapStates = $derived.by(() => {
		const out: Record<ID, CellState> = {};
		if (schedule && shown >= 0 && shown < schedule.slotCount) {
			schedule.standIds.forEach((id, i) => (out[id] = schedule.cells[shown][i]));
		}
		return out;
	});
	const arrows = $derived.by((): MapArrow[] => {
		const posOf = (p: Position): Point | null =>
			p.kind === 'stand'
				? (store.stand(p.standId)?.pos ?? null)
				: p.kind === 'off'
					? null
					: store.facility.breakRoom;
		const out: MapArrow[] = [];
		for (const m of moves) {
			const to = posOf(m.to);
			if (!to || m.to.kind !== 'stand') continue;
			out.push({
				from: posOf(m.from) ?? store.facility.breakRoom,
				to,
				color: store.standColor(m.to.standId)
			});
		}
		return out;
	});

	// --- Staffing changes -------------------------------------------------
	let sheet = $state<StaffingEventKind | null>(null);
	let form = $state({ guardId: '', standId: '', time: '', until: '', note: '' });
	let proposal = $state<{
		events: StaffingEvent[];
		schedule: Schedule;
		fromMinute: number;
		title: string;
	} | null>(null);
	let error = $state('');

	const onDutyNow = $derived(
		schedule
			? Object.keys(schedule.status).filter((id) => {
					const p = positionAt(schedule, id, Math.max(0, Math.min(schedule.slotCount - 1, slot)));
					return p.kind !== 'off';
				})
			: []
	);
	const notOnDuty = $derived(store.guards.filter((g) => g.active && !onDutyNow.includes(g.id)));
	const openStands = $derived(
		schedule && slot >= 0 && slot < schedule.slotCount
			? schedule.standIds.filter((_, i) => schedule.cells[slot][i] !== 'closed')
			: store.facility.stands.map((s) => s.id)
	);
	const closedOnDeck = $derived(
		[...(day?.events ?? [])]
			.sort((a, b) => a.at - b.at)
			.reduce<ID[]>((closed, e) => {
				if (!e.standId) return closed;
				if (e.kind === 'close' && !closed.includes(e.standId)) return [...closed, e.standId];
				if (e.kind === 'reopen') return closed.filter((id) => id !== e.standId);
				return closed;
			}, [])
	);

	function openSheet(kind: StaffingEventKind) {
		error = '';
		const now = toClock(Math.floor(minute));
		form = {
			guardId:
				kind === 'leave' ? (onDutyNow[0] ?? '') : kind === 'arrive' ? (notOnDuty[0]?.id ?? '') : '',
			standId:
				kind === 'close'
					? (openStands[openStands.length - 1] ?? '')
					: kind === 'reopen'
						? (closedOnDeck[0] ?? '')
						: '',
			time: now,
			until: day?.close ?? '18:00',
			note: ''
		};
		sheet = kind;
	}

	function propose() {
		if (!sheet || !schedule) return;
		const at = toMinutes(form.time);
		if (Number.isNaN(at)) {
			error = 'Enter a valid time.';
			return;
		}
		const event: StaffingEvent = {
			id: newId('evt'),
			kind: sheet,
			at,
			note: form.note.trim(),
			loggedAt: new Date(clock.now).toISOString()
		};
		let title: string;
		if (sheet === 'leave' || sheet === 'arrive') {
			if (!form.guardId) {
				error = 'Choose a guard.';
				return;
			}
			event.guardId = form.guardId;
			if (sheet === 'arrive') {
				const until = toMinutes(form.until);
				if (Number.isNaN(until) || until <= at) {
					error = 'The guard must stay past their arrival time.';
					return;
				}
				event.until = until;
			}
			title =
				sheet === 'leave'
					? `${store.guardName(form.guardId)} goes home at ${toClock12(at)}`
					: `${store.guardName(form.guardId)} arrives at ${toClock12(at)}`;
		} else {
			if (!form.standId) {
				error = 'Choose a stand.';
				return;
			}
			event.standId = form.standId;
			title =
				sheet === 'close'
					? `Close ${store.standName(form.standId)} at ${toClock12(at)}`
					: `Reopen ${store.standName(form.standId)} at ${toClock12(at)}`;
		}
		const fromMinute = Math.min(minute, at);
		const next = store.proposeReplan(date, [event], fromMinute);
		proposal = { events: [event], schedule: next, fromMinute, title };
		sheet = null;
	}

	function apply() {
		if (!proposal) return;
		store.commitReplan(date, proposal.events, proposal.schedule);
		proposal = null;
	}

	const proposalChanges = $derived.by(() => {
		if (!proposal || !schedule) return [];
		const F = proposal.schedule.frozenSlots;
		const all = diffSchedules(schedule, proposal.schedule, F).filter((c) => c.slot < F + 4);
		// A guard who simply goes off duty is listed once, at the first slot it happens.
		const offOnly = new Set(
			[...new Set(all.map((c) => c.guardId))].filter((id) =>
				all.filter((c) => c.guardId === id).every((c) => c.after.kind === 'off')
			)
		);
		const changes = all.filter(
			(c) =>
				!offOnly.has(c.guardId) ||
				c.slot === Math.min(...all.filter((x) => x.guardId === c.guardId).map((x) => x.slot))
		);
		const slots = [...new Set(changes.map((c) => c.slot))].sort((a, b) => a - b);
		return slots.map((s) => [s, changes.filter((c) => c.slot === s)] as const);
	});
	const proposalAdvice = $derived(
		proposal
			? closureAdvice(proposal.schedule, proposal.schedule.frozenSlots, (id) => store.standName(id))
			: []
	);
	const gapsAfter = (s: Schedule, from: number) =>
		s.cells.slice(from).reduce((n, row) => n + row.filter((c) => c === 'uncovered').length, 0);

	// --- Practice clock -----------------------------------------------------
	let practice = $state(false);
	let practiceTime = $state('14:10');

	function buildToday() {
		store.date = date;
		store.ensureDay(date);
		store.buildPlan(date);
	}
</script>

<svelte:head>
	<title>Deck — {store.facility.name}</title>
</svelte:head>

<div class="deck" class:flash>
	<header class="bar">
		<a href={resolve('/')} class="home" aria-label="Back to Guardwheel">
			<Logo size={30} light wordmark={false} />
		</a>
		<div class="where">
			<strong>{store.facility.name}</strong>
			<span>{schedule ? `${longDate(date)} · revision ${schedule.revision}` : longDate(date)}</span>
		</div>
		<span class="spacer"></span>
		{#if clock.simulated}
			<button
				class="sim"
				type="button"
				onclick={() => clock.simulate(null)}
				title="Return to the real clock"
			>
				<Icon name="clock" size={16} /> Practice clock · use real time
			</button>
		{/if}
		<div class="clock tabular" aria-live="off">{toClock12(Math.floor(minute))}</div>
		<button
			class="bar-btn"
			type="button"
			aria-label={store.data.settings.sound ? 'Mute rotation chime' : 'Unmute rotation chime'}
			onclick={() => {
				store.data.settings.sound = !store.data.settings.sound;
				if (store.data.settings.sound) chime(1);
			}}
		>
			<Icon name={store.data.settings.sound ? 'volume' : 'volumeOff'} />
		</button>
		<button
			class="bar-btn"
			type="button"
			aria-label="Practice clock"
			onclick={() => (practice = true)}
		>
			<Icon name="clock" />
		</button>
		<button
			class="bar-btn"
			type="button"
			aria-label="Full screen"
			onclick={() =>
				document.fullscreenElement
					? document.exitFullscreen()
					: document.documentElement.requestFullscreen?.()}
		>
			<Icon name="expand" />
		</button>
		<a class="bar-btn exit" href={resolve('/plan')}>Exit deck</a>
	</header>

	{#if phase === 'none'}
		<section class="center">
			<div class="card big-empty">
				<Logo size={64} wordmark={false} />
				<h1>No rotation for today</h1>
				<p class="muted">
					{#if (day?.shifts.length ?? 0) > 0}
						{day?.shifts.length} guards are on today's roster. Build the wheel to start the deck.
					{:else}
						Add today's shifts on the plan page, then build the wheel.
					{/if}
				</p>
				<div class="row">
					{#if (day?.shifts.length ?? 0) > 0}
						<button class="btn primary large" type="button" onclick={buildToday}>
							<Icon name="wheel" /> Build now
						</button>
					{/if}
					<a class="btn large" href={resolve('/plan')}>Open plan</a>
				</div>
			</div>
		</section>
	{:else if phase === 'after' && schedule}
		<section class="center">
			<div class="card big-empty">
				<Logo size={64} wordmark={false} />
				<h1>The pool is closed</h1>
				<p class="muted">
					Today's wheel ran {schedule.slotCount} rotations with {Math.round(
						schedule.metrics.coveragePct
					)}% coverage and {day?.events.length ?? 0} staffing change{day?.events.length === 1
						? ''
						: 's'}.
				</p>
				<a class="btn large" href={resolve('/plan')}>Review the day</a>
			</div>
		</section>
	{:else if schedule}
		<section class="main">
			<div class="left">
				<div class="countdown card" class:soon={secondsToNext <= 60}>
					<span class="eyebrow">{phase === 'before' ? 'Pool opens' : 'Next rotation'}</span>
					<span class="time tabular" data-testid="countdown">{formatCountdown(secondsToNext)}</span>
					<span class="at">at {toClock12(nextAt)}</span>
				</div>

				{#if flash}
					<div class="rotate-now" role="alert">
						<Icon name="refresh" size={22} /> Rotate now — everyone push one stand.
					</div>
				{/if}

				{#each advice.slice(0, 2) as item (item.standId + item.from)}
					<div class="closure" role="alert">
						<Icon name="ban" size={22} />
						<div>
							<strong>{item.text}</strong>
							<span>Keep patrons out of the zone or call in a guard.</span>
						</div>
					</div>
				{/each}

				<div class="card moves">
					<div class="card-head">
						<h2>{phase === 'before' ? 'Opening line-up' : `Moves at ${toClock12(nextAt)}`}</h2>
						<span class="badge">{moves.length}</span>
					</div>
					{#if moves.length === 0}
						<p class="muted">Nobody moves at this rotation.</p>
					{:else}
						<ul>
							{#each moves as move (move.guardId)}
								<li>
									<span class="who">{store.guardName(move.guardId)}</span>
									<span class="path">
										<span class="pos" class:faded={move.from.kind !== 'stand'}>
											{#if move.from.kind === 'stand'}
												<span
													class="chip"
													style="background:{store.standColor(
														move.from.standId
													)};color:{store.standInk(move.from.standId)}"
												>
													{store.stand(move.from.standId)?.code}
												</span>
											{/if}
											{label(move.from)}
										</span>
										<Icon name="arrowRight" size={18} />
										<span class="pos strong" class:faded={move.to.kind !== 'stand'}>
											{#if move.to.kind === 'stand'}
												<span
													class="chip"
													style="background:{store.standColor(
														move.to.standId
													)};color:{store.standInk(move.to.standId)}"
												>
													{store.stand(move.to.standId)?.code}
												</span>
											{/if}
											{label(move.to)}
										</span>
									</span>
								</li>
							{/each}
						</ul>
					{/if}
				</div>

				{#if onBreak.length > 0}
					<p class="muted small">
						On meal break: {onBreak.map((id) => store.guardName(id)).join(', ')}
					</p>
				{/if}
			</div>

			<div class="right card">
				<div class="view-toggle" role="tablist" aria-label="Deck view">
					<button
						type="button"
						role="tab"
						aria-selected={view === 'wheel'}
						class:on={view === 'wheel'}
						onclick={() => (view = 'wheel')}
					>
						<Icon name="wheel" size={18} /> Wheel
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={view === 'map'}
						class:on={view === 'map'}
						onclick={() => (view = 'map')}
					>
						<Icon name="map" size={18} /> Pool map
					</button>
				</div>
				{#if view === 'wheel'}
					<div class="wheel-wrap">
						<Wheel {sectors} {relief} size={560} label="Current rotation wheel">
							<div class="hub">
								<span class="hub-label">{phase === 'before' ? 'Opens' : 'Now'}</span>
								<span class="hub-time tabular">
									{toClock12(phase === 'before' ? schedule.start : slotStartMinute(schedule, slot))}
								</span>
								<span class="hub-sub">
									{phase === 'before'
										? 'first line-up shown'
										: `rotation ${slot + 1} of ${schedule.slotCount}`}
								</span>
							</div>
						</Wheel>
					</div>
				{:else}
					<div
						class="map-wrap"
						style="--ratio: {store.facility.width + 3} / {store.facility.height + 3}"
					>
						<PoolMap
							facility={store.facility}
							labels={mapLabels}
							states={mapStates}
							{arrows}
							title="Pool map with next moves"
						/>
					</div>
				{/if}
			</div>
		</section>

		<footer class="actions">
			<button
				class="btn large danger"
				type="button"
				onclick={() => openSheet('leave')}
				data-testid="leave"
			>
				<Icon name="userMinus" /> Guard going home
			</button>
			<button
				class="btn large"
				type="button"
				onclick={() => openSheet('arrive')}
				disabled={notOnDuty.length === 0}
			>
				<Icon name="userPlus" /> Guard arriving
			</button>
			<button class="btn large" type="button" onclick={() => openSheet('close')}>
				<Icon name="ban" /> Close a zone
			</button>
			<button
				class="btn large"
				type="button"
				onclick={() => openSheet('reopen')}
				disabled={closedOnDeck.length === 0}
			>
				<Icon name="unlock" /> Reopen a zone
			</button>
		</footer>
	{/if}
</div>

<Modal
	open={sheet !== null}
	title={sheet === 'leave'
		? 'Guard going home'
		: sheet === 'arrive'
			? 'Guard arriving'
			: sheet === 'close'
				? 'Close a zone'
				: 'Reopen a zone'}
	subtitle="Guardwheel rebuilds the rest of the day and shows you the new wheel before anything changes."
	onclose={() => (sheet = null)}
>
	<div class="sheet">
		{#if sheet === 'leave' || sheet === 'arrive'}
			<label class="field">
				<span>Guard</span>
				<select class="select" bind:value={form.guardId}>
					{#each sheet === 'leave' ? onDutyNow
								.map((id) => store.guard(id))
								.filter((g) => !!g) : notOnDuty as g (g!.id)}
						<option value={g!.id}>{g!.name}</option>
					{/each}
				</select>
			</label>
		{:else}
			<label class="field">
				<span>Zone</span>
				<select class="select" bind:value={form.standId}>
					{#each sheet === 'close' ? openStands : closedOnDeck as id (id)}
						<option value={id}>{store.stand(id)?.code} · {store.standName(id)}</option>
					{/each}
				</select>
			</label>
		{/if}
		<div class="form-grid">
			<label class="field">
				<span>{sheet === 'arrive' ? 'Arrives at' : 'From'}</span><input
					class="input"
					type="time"
					bind:value={form.time}
				/>
			</label>
			{#if sheet === 'arrive'}
				<label class="field">
					<span>Can stay until</span><input class="input" type="time" bind:value={form.until} />
				</label>
			{/if}
		</div>
		<label class="field">
			<span>Note <span class="hint">(goes in the staffing log)</span></span>
			<input
				class="input"
				bind:value={form.note}
				placeholder={sheet === 'close'
					? 'e.g. Thunder heard — clear the slide'
					: sheet === 'leave'
						? 'e.g. Sent home sick'
						: 'e.g. Called in from the on-call list'}
			/>
		</label>
		{#if error}<p class="err" role="alert">{error}</p>{/if}
	</div>
	{#snippet actions()}
		<button class="btn" type="button" onclick={() => (sheet = null)}>Cancel</button>
		<button class="btn primary" type="button" onclick={propose} data-testid="propose">
			<Icon name="wheel" size={18} /> Rebuild the wheel
		</button>
	{/snippet}
</Modal>

<Modal
	open={proposal !== null}
	title="New wheel ready"
	subtitle={proposal?.title ?? ''}
	wide
	onclose={() => (proposal = null)}
>
	{#if proposal && schedule}
		{@const before = gapsAfter(schedule, proposal.schedule.frozenSlots)}
		{@const after = gapsAfter(proposal.schedule, proposal.schedule.frozenSlots)}
		<div class="proposal">
			<div class="summary row">
				<span class="badge {after === 0 ? 'good' : 'critical'}">
					{after === 0
						? 'Every open zone stays covered'
						: `${after} zone-rotation${after === 1 ? '' : 's'} need closing`}
				</span>
				{#if after !== before}
					<span class="badge">{before} → {after} gaps for the rest of the day</span>
				{/if}
				<span class="badge water">Solved in {proposal.schedule.metrics.solveMs} ms</span>
			</div>

			{#if proposalAdvice.length > 0}
				<div class="closures">
					{#each proposalAdvice as item (item.standId + item.from)}
						<div class="closure small-closure">
							<Icon name="ban" size={18} /><strong>{item.text}</strong>
						</div>
					{/each}
				</div>
			{/if}

			<h3>Changes in the next hour</h3>
			{#if proposalChanges.length === 0}
				<p class="muted">No one's next hour changes.</p>
			{:else}
				{#each proposalChanges as [s, changes] (s)}
					<div class="change-slot">
						<span class="slot-time tabular">
							{s === proposal.schedule.frozenSlots &&
							slotStartMinute(proposal.schedule, s) <= minute
								? 'Now'
								: toClock12(slotStartMinute(proposal.schedule, s))}
						</span>
						<ul>
							{#each changes as c (c.guardId)}
								<li>
									<strong>{store.guardName(c.guardId)}</strong>
									{#if c.after.kind === 'off'}
										<span class="strong">goes off duty</span>
										<span class="muted">(was {label(c.before)})</span>
									{:else}
										<span class="muted">{label(c.before)}</span>
										<Icon name="arrowRight" size={15} />
										<span class="strong">{label(c.after)}</span>
									{/if}
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			{/if}
		</div>
	{/if}
	{#snippet actions()}
		<button class="btn" type="button" onclick={() => (proposal = null)}>Discard</button>
		<button class="btn water large" type="button" onclick={apply} data-testid="apply">
			<Icon name="check" /> Apply new wheel
		</button>
	{/snippet}
</Modal>

<Modal
	open={practice}
	title="Practice clock"
	subtitle="Run the deck at another time of day for drills, training or demos. It keeps ticking from the time you choose."
	onclose={() => (practice = false)}
>
	<label class="field">
		<span>Start the deck clock at</span><input
			class="input"
			type="time"
			bind:value={practiceTime}
		/>
	</label>
	{#snippet actions()}
		<button
			class="btn"
			type="button"
			onclick={() => {
				clock.simulate(null);
				practice = false;
			}}
		>
			Use real time
		</button>
		<button
			class="btn primary"
			type="button"
			onclick={() => {
				clock.simulate(practiceTime);
				practice = false;
			}}
		>
			Start practice clock
		</button>
	{/snippet}
</Modal>

<style>
	.deck {
		min-height: 100vh;
		display: grid;
		grid-template-rows: auto 1fr auto;
		background: #eaf1f4;
		transition: box-shadow 0.3s;
	}
	.deck.flash {
		box-shadow: inset 0 0 0 6px var(--water);
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 10px 18px;
		background: var(--ink);
		color: #fff;
	}
	.home {
		display: grid;
	}
	.where {
		display: grid;
		line-height: 1.25;
	}
	.where span {
		font-size: 0.8rem;
		color: #9fc0cf;
	}
	.clock {
		font-size: 1.7rem;
		font-weight: 800;
		letter-spacing: -0.01em;
		padding: 0 6px;
	}
	.bar-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		height: 44px;
		padding: 0 12px;
		border-radius: 11px;
		border: 1px solid rgb(255 255 255 / 0.16);
		background: rgb(255 255 255 / 0.06);
		color: #fff;
		cursor: pointer;
		font-weight: 650;
		text-decoration: none;
	}
	.bar-btn:hover {
		background: rgb(255 255 255 / 0.14);
	}
	.sim {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		border: none;
		background: var(--warning);
		color: #0b0b0b;
		font-weight: 700;
		font-size: 0.82rem;
		border-radius: 999px;
		padding: 6px 12px;
		cursor: pointer;
	}
	.main {
		display: grid;
		grid-template-columns: minmax(320px, 420px) 1fr;
		gap: 18px;
		padding: 18px;
		min-height: 0;
	}
	.left {
		display: grid;
		gap: 14px;
		align-content: start;
	}
	.countdown {
		display: grid;
		justify-items: start;
		gap: 0;
		background: var(--ink);
		color: #fff;
		border: none;
		padding: 18px 22px;
	}
	.countdown .eyebrow {
		font-size: 0.78rem;
		text-transform: uppercase;
		letter-spacing: 0.12em;
		color: #9fc0cf;
		font-weight: 750;
	}
	.countdown .time {
		font-size: 5.2rem;
		font-weight: 800;
		line-height: 1;
		letter-spacing: -0.03em;
		margin: 6px 0 4px;
	}
	.countdown .at {
		color: #c2d6df;
		font-weight: 600;
	}
	.countdown.soon {
		background: linear-gradient(135deg, #0e6e8c, #0b2a3c);
	}
	.rotate-now {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 14px 16px;
		border-radius: 14px;
		background: var(--water);
		color: #fff;
		font-weight: 750;
		font-size: 1.05rem;
		animation: pop 0.4s ease-out;
	}
	.closure {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 14px 16px;
		border-radius: 14px;
		background: var(--critical);
		color: #fff;
	}
	.closure div {
		display: grid;
	}
	.closure span {
		opacity: 0.9;
		font-size: 0.88rem;
	}
	.small-closure {
		padding: 10px 12px;
		align-items: center;
		font-size: 0.92rem;
	}
	.moves ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 2px;
	}
	.moves li {
		display: grid;
		gap: 2px;
		padding: 10px 2px;
		border-bottom: 1px solid var(--line);
	}
	.moves li:last-child {
		border-bottom: none;
	}
	.who {
		font-weight: 750;
		font-size: 1.08rem;
	}
	.path {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--ink-2);
		flex-wrap: wrap;
	}
	.pos {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.pos.faded {
		color: var(--muted);
	}
	.strong {
		font-weight: 700;
		color: var(--ink);
	}
	.right {
		display: grid;
		grid-template-rows: auto 1fr;
		gap: 10px;
		min-height: 0;
	}
	.view-toggle {
		display: inline-flex;
		justify-self: end;
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: 12px;
		padding: 4px;
	}
	.view-toggle button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		border: none;
		background: transparent;
		padding: 8px 14px;
		border-radius: 9px;
		font-weight: 650;
		cursor: pointer;
		color: var(--ink-2);
	}
	.view-toggle button.on {
		background: var(--surface);
		color: var(--ink);
		box-shadow: var(--shadow-sm);
	}
	.wheel-wrap {
		display: grid;
		place-items: center;
		min-height: 0;
	}
	.map-wrap {
		width: 100%;
		aspect-ratio: var(--ratio);
		align-self: center;
	}
	.hub {
		display: grid;
		gap: 2px;
	}
	.hub-label {
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.12em;
		color: var(--muted);
		font-weight: 750;
	}
	.hub-time {
		font-size: 2.15rem;
		font-weight: 800;
		letter-spacing: -0.02em;
		line-height: 1.05;
	}
	.hub-sub {
		font-size: 0.8rem;
		color: var(--muted);
	}
	.actions {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 12px;
		padding: 0 18px 18px;
	}
	.center {
		display: grid;
		place-items: center;
		padding: 24px;
	}
	.big-empty {
		display: grid;
		justify-items: center;
		text-align: center;
		gap: 12px;
		padding: 40px;
		max-width: 520px;
	}
	.sheet {
		display: grid;
		gap: 14px;
	}
	.err {
		color: #9b1c1d;
		font-weight: 600;
	}
	.proposal {
		display: grid;
		gap: 14px;
	}
	.closures {
		display: grid;
		gap: 8px;
	}
	.change-slot {
		display: grid;
		grid-template-columns: 84px 1fr;
		gap: 10px;
		padding: 10px 0;
		border-top: 1px solid var(--line);
	}
	.slot-time {
		font-weight: 800;
	}
	.change-slot ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 6px;
	}
	.change-slot li {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	@keyframes pop {
		from {
			transform: scale(0.96);
			opacity: 0;
		}
	}
	@media (max-width: 1000px) {
		.main {
			grid-template-columns: 1fr;
		}
		.actions {
			grid-template-columns: repeat(2, 1fr);
		}
		.where span {
			display: none;
		}
	}
</style>
