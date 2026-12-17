<script lang="ts">
	import { toClock } from '../domain/time.ts';
	import type { Guard, ID, Schedule, Stand } from '../domain/types.ts';
	import { firstName } from '../ui/colors.ts';

	interface Props {
		schedule: Schedule;
		mode: 'guards' | 'stands';
		guards: Guard[];
		stands: Stand[];
		colorOf: (standId: ID) => string;
		inkOf: (standId: ID) => string;
		nowMinute?: number | null;
		selectedSlot?: number | null;
		onselectslot?: (slot: number) => void;
	}

	let {
		schedule,
		mode,
		guards,
		stands,
		colorOf,
		inkOf,
		nowMinute = null,
		selectedSlot = null,
		onselectslot
	}: Props = $props();

	const CELL = 26;
	const standById = $derived(new Map(stands.map((s) => [s.id, s])));
	const guardById = $derived(new Map(guards.map((g) => [g.id, g])));

	const guardRows = $derived(
		Object.keys(schedule.status)
			.filter((id) => schedule.status[id].some((s) => s !== 'off'))
			.map((id) => guardById.get(id))
			.filter((g): g is Guard => !!g)
	);

	const slots = $derived(Array.from({ length: schedule.slotCount }, (_, t) => t));
	const nowOffset = $derived(
		nowMinute === null ? null : ((nowMinute - schedule.start) / schedule.intervalMin) * (CELL + 2)
	);
	const showNow = $derived(
		nowOffset !== null && nowOffset >= 0 && nowOffset <= schedule.slotCount * (CELL + 2)
	);

	let tip = $state<{ x: number; y: number; title: string; body: string } | null>(null);

	function slotTime(t: number) {
		const a = schedule.start + t * schedule.intervalMin;
		return `${toClock(a)}–${toClock(a + schedule.intervalMin)}`;
	}

	function show(event: MouseEvent | FocusEvent, title: string, body: string) {
		const target = event.currentTarget as HTMLElement;
		const rect = target.getBoundingClientRect();
		tip = { x: rect.left + rect.width / 2, y: rect.top, title, body };
	}

	function standForGuard(guardId: ID, t: number): Stand | undefined {
		const idx = schedule.grid[t].indexOf(guardId);
		return idx >= 0 ? standById.get(schedule.standIds[idx]) : undefined;
	}
</script>

<div class="timeline" style="--cell: {CELL}px">
	<div class="scroller">
		<div
			class="grid"
			style="grid-template-columns: 168px repeat({schedule.slotCount}, var(--cell));"
		>
			<div class="corner">{mode === 'guards' ? 'Guard' : 'Stand'}</div>
			{#each slots as t (t)}
				{@const minute = schedule.start + t * schedule.intervalMin}
				<button
					type="button"
					class="hour"
					class:major={minute % 60 === 0}
					class:selected={selectedSlot === t}
					onclick={() => onselectslot?.(t)}
					aria-label="Show {slotTime(t)}"
				>
					{#if minute % 60 === 0}{toClock(minute)}{/if}
				</button>
			{/each}

			{#if mode === 'guards'}
				{#each guardRows as guard (guard.id)}
					<div class="row-label" title={guard.name}>
						<span class="name">{guard.name}</span>
						<span class="meta tabular">
							{Math.round((schedule.metrics.surveillanceMin[guard.id] ?? 0) / 6) / 10} h
						</span>
					</div>
					{#each slots as t (t)}
						{@const state = schedule.status[guard.id][t]}
						{@const stand = state === 'stand' ? standForGuard(guard.id, t) : undefined}
						{#if stand}
							<div
								class="cell stand"
								class:sel={selectedSlot === t}
								style="background: {colorOf(stand.id)}; color: {inkOf(stand.id)}"
								role="img"
								aria-label="{guard.name}, {slotTime(t)}: {stand.name}"
								onmouseenter={(e) =>
									show(e, `${guard.name} · ${slotTime(t)}`, `On ${stand.name} (${stand.code})`)}
								onmouseleave={() => (tip = null)}
							>
								{stand.code}
							</div>
						{:else if state === 'relief'}
							<div
								class="cell relief"
								class:sel={selectedSlot === t}
								role="img"
								aria-label="{guard.name}, {slotTime(t)}: relief"
								onmouseenter={(e) =>
									show(e, `${guard.name} · ${slotTime(t)}`, 'Relief — off surveillance')}
								onmouseleave={() => (tip = null)}
							></div>
						{:else if state === 'break'}
							<div
								class="cell break"
								class:sel={selectedSlot === t}
								role="img"
								aria-label="{guard.name}, {slotTime(t)}: meal break"
								onmouseenter={(e) => show(e, `${guard.name} · ${slotTime(t)}`, 'Meal break')}
								onmouseleave={() => (tip = null)}
							>
								B
							</div>
						{:else}
							<div class="cell off" class:sel={selectedSlot === t}></div>
						{/if}
					{/each}
				{/each}
			{:else}
				{#each schedule.standIds as standId, s (standId)}
					{@const stand = standById.get(standId)}
					<div class="row-label">
						<span class="chip" style="background: {colorOf(standId)}; color: {inkOf(standId)}">
							{stand?.code ?? '?'}
						</span>
						<span class="name">{stand?.name ?? standId}</span>
					</div>
					{#each slots as t (t)}
						{@const cell = schedule.cells[t][s]}
						{@const guardId = schedule.grid[t][s]}
						{#if cell === 'covered' && guardId}
							{@const g = guardById.get(guardId)}
							<div
								class="cell stand tint"
								class:sel={selectedSlot === t}
								style="--c: {colorOf(standId)}"
								role="img"
								aria-label="{stand?.name}, {slotTime(t)}: {g?.name}"
								onmouseenter={(e) => show(e, `${stand?.name} · ${slotTime(t)}`, g?.name ?? '')}
								onmouseleave={() => (tip = null)}
							>
								{firstName(g?.name ?? '?').slice(0, 3)}
							</div>
						{:else if cell === 'uncovered'}
							<div
								class="cell gap"
								class:sel={selectedSlot === t}
								role="img"
								aria-label="{stand?.name}, {slotTime(t)}: uncovered, close the zone"
								onmouseenter={(e) =>
									show(e, `${stand?.name} · ${slotTime(t)}`, 'Uncovered — close this zone')}
								onmouseleave={() => (tip = null)}
							>
								!
							</div>
						{:else}
							<div class="cell closed" class:sel={selectedSlot === t} title="Closed"></div>
						{/if}
					{/each}
				{/each}
			{/if}
		</div>
		{#if showNow && nowOffset !== null}
			<div class="now" style="left: calc(168px + {nowOffset}px)"><span>Now</span></div>
		{/if}
	</div>
	{#if tip}
		<div class="tip" style="left: {tip.x}px; top: {tip.y}px" role="tooltip">
			<strong>{tip.title}</strong>
			<span>{tip.body}</span>
		</div>
	{/if}
</div>

<style>
	.timeline {
		position: relative;
	}
	.scroller {
		position: relative;
		overflow-x: auto;
		padding-bottom: 6px;
	}
	.grid {
		display: grid;
		gap: 2px;
		width: max-content;
		align-items: stretch;
	}
	.corner {
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
		font-weight: 650;
		display: flex;
		align-items: flex-end;
		padding: 0 10px 4px 2px;
		position: sticky;
		left: 0;
		background: var(--surface);
		z-index: 2;
	}
	.hour {
		all: unset;
		height: 26px;
		font-size: 0.7rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		overflow: visible;
		border-left: 1px solid transparent;
		cursor: pointer;
		position: relative;
		display: flex;
		align-items: flex-end;
		padding-bottom: 4px;
	}
	.hour.major {
		border-left-color: var(--line-strong);
		padding-left: 3px;
		color: var(--ink-2);
		font-weight: 650;
	}
	.hour.selected::after {
		content: '';
		position: absolute;
		left: 50%;
		bottom: -1px;
		width: 6px;
		height: 6px;
		margin-left: -3px;
		border-radius: 50%;
		background: var(--ink);
	}
	.hour:focus-visible {
		outline: 2px solid var(--water);
	}
	.row-label {
		display: flex;
		align-items: center;
		gap: 8px;
		padding-right: 10px;
		height: var(--cell);
		position: sticky;
		left: 0;
		background: var(--surface);
		z-index: 1;
		min-width: 0;
	}
	.row-label .name {
		font-size: 0.84rem;
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		flex: 1;
	}
	.row-label .meta {
		font-size: 0.74rem;
		color: var(--muted);
	}
	.row-label .chip {
		min-width: 22px;
		height: 22px;
	}
	.cell {
		height: var(--cell);
		border-radius: 4px;
		display: grid;
		place-items: center;
		font-size: 0.72rem;
		font-weight: 800;
	}
	.cell.sel {
		box-shadow: inset 0 0 0 2px var(--ink);
	}
	.cell.off.sel,
	.cell.closed.sel {
		box-shadow: none;
		background: rgb(11 42 60 / 0.07);
	}
	.cell.stand.tint {
		background: color-mix(in srgb, var(--c) 22%, white);
		box-shadow: inset 3px 0 0 var(--c);
		color: var(--ink);
		font-weight: 700;
		font-size: 0.66rem;
	}
	.cell.stand.tint.sel {
		box-shadow:
			inset 3px 0 0 var(--c),
			inset 0 0 0 2px var(--ink);
	}
	.cell.relief {
		background: #e9f0f3;
	}
	.cell.break {
		background: repeating-linear-gradient(135deg, #fff3d6 0 4px, #f8e2a9 4px 6px);
		color: #7a5200;
		font-size: 0.66rem;
	}
	.cell.off {
		background: transparent;
	}
	.cell.gap {
		background: repeating-linear-gradient(45deg, #fbe9e9 0 4px, #dc3c3d 4px 7px);
		color: #fff;
		text-shadow: 0 0 2px #9b1c1d;
	}
	.cell.closed {
		background: repeating-linear-gradient(135deg, #f2f6f8 0 4px, #dbe5ea 4px 6px);
	}
	.now {
		position: absolute;
		top: 0;
		bottom: 6px;
		width: 2px;
		background: var(--red);
		pointer-events: none;
		z-index: 3;
	}
	.now span {
		position: absolute;
		top: 2px;
		left: 4px;
		font-size: 0.64rem;
		font-weight: 800;
		color: var(--red);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	.tip {
		position: fixed;
		transform: translate(-50%, calc(-100% - 8px));
		background: var(--ink);
		color: #fff;
		padding: 7px 10px;
		border-radius: 8px;
		font-size: 0.8rem;
		display: grid;
		gap: 1px;
		pointer-events: none;
		z-index: 50;
		box-shadow: var(--shadow-lg);
		white-space: nowrap;
	}
	.tip span {
		opacity: 0.85;
	}
</style>
