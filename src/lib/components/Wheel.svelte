<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { CellState } from '../domain/types.ts';

	export interface WheelSector {
		id: string;
		code: string;
		name: string;
		color: string;
		ink: string;
		guard: string | null;
		state: CellState;
		/** Guard arriving at this stand at the next rotation. */
		next?: string | null;
	}

	interface Props {
		sectors: WheelSector[];
		relief: string[];
		size?: number;
		children?: Snippet;
		label?: string;
	}

	let { sectors, relief, size = 420, children, label = 'Rotation wheel' }: Props = $props();

	const uid = $props.id();
	const C = 210;
	const R = 202;
	const r = 108;
	const GAP_DEG = 1.4;

	type Seg =
		| (WheelSector & { a0: number; a1: number; relief?: false })
		| { relief: true; a0: number; a1: number };

	const segments = $derived.by((): Seg[] => {
		const items: Seg[] = sectors
			.filter((s) => s.state !== 'closed')
			.map((s) => ({ ...s, a0: 0, a1: 0 }));
		items.push({ relief: true, a0: 0, a1: 0 });
		const n = items.length;
		const span = 360 / n;
		items.forEach((item, i) => {
			item.a0 = i * span - span / 2 + GAP_DEG / 2;
			item.a1 = (i + 1) * span - span / 2 - GAP_DEG / 2;
		});
		return items;
	});

	function polar(radius: number, deg: number): [number, number] {
		const rad = ((deg - 90) * Math.PI) / 180;
		return [C + radius * Math.cos(rad), C + radius * Math.sin(rad)];
	}

	function sector(a0: number, a1: number, outer = R, inner = r): string {
		const large = a1 - a0 > 180 ? 1 : 0;
		const [x0, y0] = polar(outer, a0);
		const [x1, y1] = polar(outer, a1);
		const [x2, y2] = polar(inner, a1);
		const [x3, y3] = polar(inner, a0);
		return `M ${x0} ${y0} A ${outer} ${outer} 0 ${large} 1 ${x1} ${y1} L ${x2} ${y2} A ${inner} ${inner} 0 ${large} 0 ${x3} ${y3} Z`;
	}

	function mid(a0: number, a1: number, radius: number): [number, number] {
		return polar(radius, (a0 + a1) / 2);
	}

	function short(name: string | null | undefined, max = 11): string {
		if (!name) return '';
		return name.length > max ? name.slice(0, max - 1) + '…' : name;
	}
</script>

<svg class="wheel" width={size} height={size} viewBox="0 0 420 420" role="img" aria-label={label}>
	<defs>
		<pattern
			id="{uid}-relief"
			width="10"
			height="10"
			patternUnits="userSpaceOnUse"
			patternTransform="rotate(45)"
		>
			<rect width="10" height="10" fill="#ffffff" />
			<rect width="4" height="10" fill="#e5383b" opacity="0.9" />
		</pattern>
		<pattern
			id="{uid}-gap"
			width="8"
			height="8"
			patternUnits="userSpaceOnUse"
			patternTransform="rotate(45)"
		>
			<rect width="8" height="8" fill="#fbe9e9" />
			<rect width="3" height="8" fill="#dc3c3d" />
		</pattern>
		<filter id="{uid}-shadow" x="-20%" y="-20%" width="140%" height="140%">
			<feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#0b2a3c" flood-opacity="0.12" />
		</filter>
	</defs>

	<circle cx={C} cy={C} r={R + 4} fill="#ffffff" filter="url(#{uid}-shadow)" />

	{#each segments as seg (seg.relief ? 'relief' : seg.id)}
		{#if seg.relief}
			<path d={sector(seg.a0, seg.a1)} fill="url(#{uid}-relief)" />
		{:else}
			<path
				d={sector(seg.a0, seg.a1)}
				fill={seg.state === 'uncovered' ? `url(#${uid}-gap)` : seg.color}
			/>
		{/if}
	{/each}

	<circle cx={C} cy={C} r={r - 8} fill="#ffffff" stroke="#dbe5ea" stroke-width="1.5" />

	{#each segments as seg (seg.relief ? 'relief-label' : `${seg.id}-label`)}
		{#if seg.relief}
			{@const [lx, ly] = mid(seg.a0, seg.a1, (R + r) / 2)}
			{@const shownNames = relief.slice(0, 3)}
			{@const h = 26 + Math.max(1, shownNames.length) * 15 + (relief.length > 3 ? 13 : 0)}
			<g transform="translate({lx} {ly - h / 2})">
				<rect
					x="-48"
					y="0"
					width="96"
					height={h}
					rx="10"
					fill="#ffffff"
					stroke="#f2c2c2"
					stroke-width="1"
				/>
				<text class="relief-title" text-anchor="middle" y="17">RELIEF</text>
				{#if shownNames.length === 0}
					<text class="relief-more" text-anchor="middle" y="33">nobody</text>
				{/if}
				{#each shownNames as name, k (k)}
					<text class="relief-name" text-anchor="middle" y={33 + k * 15}>{short(name, 11)}</text>
				{/each}
				{#if relief.length > 3}
					<text class="relief-more" text-anchor="middle" y={33 + 3 * 15 - 2}>
						+{relief.length - 3} more
					</text>
				{/if}
			</g>
		{:else}
			{@const uncovered = seg.state === 'uncovered'}
			{@const [cx, cy] = mid(seg.a0, seg.a1, (R + r) / 2)}
			{@const ink = uncovered ? '#9b1c1d' : seg.ink}
			<text class="code" x={cx} y={cy - 17} text-anchor="middle" fill={ink}>
				{seg.code} · {short(seg.name, 11)}
			</text>
			<text class="guard" x={cx} y={cy + 5} text-anchor="middle" fill={ink}>
				{uncovered ? 'CLOSE' : short(seg.guard, 10)}
			</text>
			{#if seg.next && seg.next !== seg.guard}
				<text class="next" x={cx} y={cy + 22} text-anchor="middle" fill={ink}>
					next {short(seg.next, 9)}
				</text>
			{/if}
		{/if}
	{/each}

	<foreignObject x={C - (r - 16)} y={C - (r - 16)} width={(r - 16) * 2} height={(r - 16) * 2}>
		<div class="hub">
			{@render children?.()}
		</div>
	</foreignObject>
</svg>

<style>
	.wheel {
		display: block;
		max-width: 100%;
		height: auto;
		overflow: visible;
	}
	.code {
		font-size: 10.5px;
		font-weight: 750;
		letter-spacing: 0.02em;
		opacity: 0.92;
	}
	.guard {
		font-size: 17px;
		font-weight: 750;
	}
	.next {
		font-size: 11.5px;
		font-weight: 650;
		opacity: 0.92;
	}
	.relief-title {
		font-size: 10.5px;
		font-weight: 800;
		letter-spacing: 0.12em;
		fill: #c9282b;
	}
	.relief-name {
		font-size: 12.5px;
		font-weight: 700;
		fill: #0b2a3c;
	}
	.relief-more {
		font-size: 11px;
		fill: #627987;
	}
	.hub {
		width: 100%;
		height: 100%;
		display: grid;
		place-items: center;
		text-align: center;
	}
</style>
