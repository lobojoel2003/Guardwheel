<script lang="ts">
	import type { Snippet } from 'svelte';
	import { centroid, pointsToPath } from '../domain/geometry.ts';
	import type { CellState, Facility, ID, Point } from '../domain/types.ts';
	import { standColor, standInk } from '../ui/colors.ts';

	export interface MapArrow {
		from: Point;
		to: Point;
		color?: string;
	}

	interface Props {
		facility: Facility;
		/** Guard label shown on each stand (e.g. first name), or null when nobody is there. */
		labels?: Record<ID, string | null>;
		states?: Record<ID, CellState>;
		arrows?: MapArrow[];
		selectedId?: ID | null;
		showZones?: boolean;
		showShapeLabels?: boolean;
		onstandclick?: (id: ID) => void;
		svg?: SVGSVGElement | null;
		children?: Snippet;
		title?: string;
	}

	let {
		facility,
		labels,
		states,
		arrows = [],
		selectedId = null,
		showZones = true,
		showShapeLabels = true,
		onstandclick,
		svg = $bindable(null),
		children,
		title = 'Pool map'
	}: Props = $props();

	const uid = $props.id();
	const pad = 1.5;
	const viewBox = $derived(
		`${-pad} ${-pad} ${facility.width + pad * 2} ${facility.height + pad * 2}`
	);

	const shapeFill: Record<string, string> = {
		pool: `url(#${uid}-water)`,
		deep: `url(#${uid}-deep)`,
		shallow: '#cbeef8',
		feature: '#b5e5f2'
	};

	function curve(a: Point, b: Point): string {
		const mx = (a.x + b.x) / 2;
		const my = (a.y + b.y) / 2;
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const len = Math.hypot(dx, dy) || 1;
		const bend = Math.min(4, len * 0.18);
		const cx = mx - (dy / len) * bend;
		const cy = my + (dx / len) * bend;
		// Stop short of the target marker.
		const ex = b.x - (dx / len) * 1.9;
		const ey = b.y - (dy / len) * 1.9;
		const sx = a.x + (dx / len) * 1.6;
		const sy = a.y + (dy / len) * 1.6;
		return `M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`;
	}
</script>

<svg
	bind:this={svg}
	class="pool-map"
	{viewBox}
	role="img"
	aria-label={title}
	preserveAspectRatio="xMidYMid meet"
>
	<defs>
		<linearGradient id="{uid}-water" x1="0" y1="0" x2="1" y2="1">
			<stop offset="0" stop-color="#aee3f3" />
			<stop offset="1" stop-color="#86d1e8" />
		</linearGradient>
		<linearGradient id="{uid}-deep" x1="0" y1="0" x2="1" y2="1">
			<stop offset="0" stop-color="#5fbad8" />
			<stop offset="1" stop-color="#3a9fc2" />
		</linearGradient>
		<pattern id="{uid}-grid" width="5" height="5" patternUnits="userSpaceOnUse">
			<path d="M 5 0 L 0 0 0 5" fill="none" stroke="#d6e2e8" stroke-width="0.06" />
		</pattern>
		<pattern
			id="{uid}-gap"
			width="1.2"
			height="1.2"
			patternUnits="userSpaceOnUse"
			patternTransform="rotate(45)"
		>
			<rect width="1.2" height="1.2" fill="rgb(220 60 61 / 0.18)" />
			<line x1="0" y1="0" x2="0" y2="1.2" stroke="#dc3c3d" stroke-width="0.35" />
		</pattern>
		<pattern
			id="{uid}-closed"
			width="1.2"
			height="1.2"
			patternUnits="userSpaceOnUse"
			patternTransform="rotate(135)"
		>
			<rect width="1.2" height="1.2" fill="rgb(98 121 135 / 0.14)" />
			<line x1="0" y1="0" x2="0" y2="1.2" stroke="#8ea2ad" stroke-width="0.25" />
		</pattern>
		<marker
			id="{uid}-arrow"
			viewBox="0 0 10 10"
			refX="6"
			refY="5"
			markerWidth="5"
			markerHeight="5"
			orient="auto-start-reverse"
		>
			<path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
		</marker>
	</defs>

	<rect
		x={-pad}
		y={-pad}
		width={facility.width + pad * 2}
		height={facility.height + pad * 2}
		fill="#eef3f5"
	/>
	<rect
		x="0"
		y="0"
		width={facility.width}
		height={facility.height}
		fill="url(#{uid}-grid)"
		rx="0.6"
	/>

	{#each facility.shapes as shape (shape.id)}
		<path
			d={pointsToPath(shape.points)}
			fill={shapeFill[shape.kind] ?? shapeFill.pool}
			stroke="#ffffff"
			stroke-width="0.45"
			stroke-linejoin="round"
		/>
		<path
			d={pointsToPath(shape.points)}
			fill="none"
			stroke={shape.kind === 'feature' ? '#5aa9c2' : '#7fb8cc'}
			stroke-width="0.12"
			stroke-dasharray={shape.kind === 'feature' ? '0.6 0.4' : undefined}
			stroke-linejoin="round"
		/>
	{/each}

	{#if showZones}
		{#each facility.stands as stand, i (stand.id)}
			{#if stand.zone.length >= 3}
				{@const state = states?.[stand.id]}
				<path
					d={pointsToPath(stand.zone)}
					fill={state === 'uncovered'
						? `url(#${uid}-gap)`
						: state === 'closed'
							? `url(#${uid}-closed)`
							: standColor(i)}
					fill-opacity={state === 'uncovered' || state === 'closed'
						? 1
						: selectedId === stand.id
							? 0.28
							: 0.14}
					stroke={state === 'uncovered' ? '#dc3c3d' : standColor(i)}
					stroke-width={selectedId === stand.id ? 0.28 : 0.16}
					stroke-dasharray="0.7 0.45"
				/>
			{/if}
		{/each}
	{/if}

	{#if showShapeLabels}
		{#each facility.shapes as shape (shape.id)}
			{@const c = centroid(shape.points)}
			<text x={c.x} y={c.y} class="shape-label" text-anchor="middle" dominant-baseline="middle">
				{shape.name}
			</text>
		{/each}
	{/if}

	<g class="break-room" transform="translate({facility.breakRoom.x} {facility.breakRoom.y})">
		<rect
			x="-2.6"
			y="-1"
			width="5.2"
			height="2"
			rx="0.5"
			fill="#ffffff"
			stroke="#c3d2da"
			stroke-width="0.1"
		/>
		<text y="0.08" text-anchor="middle" dominant-baseline="middle">Guard room</text>
	</g>

	{#each arrows as arrow, i (i)}
		<path
			d={curve(arrow.from, arrow.to)}
			fill="none"
			stroke={arrow.color ?? '#0b2a3c'}
			stroke-width="0.32"
			stroke-linecap="round"
			marker-end="url(#{uid}-arrow)"
			class="arrow"
		/>
	{/each}

	{#snippet standBody(stand: Facility['stands'][number], i: number)}
		{@const state = states?.[stand.id]}
		{@const label = labels?.[stand.id]}
		{#if state === 'uncovered'}
			<circle r="2.3" fill="none" stroke="#dc3c3d" stroke-width="0.3" class="pulse" />
		{/if}
		{#if selectedId === stand.id}
			<circle
				r="2.1"
				fill="none"
				stroke="#0b2a3c"
				stroke-width="0.22"
				stroke-dasharray="0.5 0.35"
			/>
		{/if}
		<circle
			r="1.35"
			fill={state === 'closed' ? '#b8c6ce' : standColor(i)}
			stroke="#ffffff"
			stroke-width="0.32"
		/>
		<text
			class="code"
			text-anchor="middle"
			dominant-baseline="central"
			fill={state === 'closed' ? '#ffffff' : standInk(i)}
		>
			{stand.code}
		</text>
		{#if labels}
			{@const text =
				state === 'closed' ? 'Closed' : state === 'uncovered' ? 'CLOSE ZONE' : (label ?? '—')}
			{@const w = Math.max(4.2, text.length * 0.62 + 1.4)}
			<g transform="translate(0 -2.95)">
				<rect
					x={-w / 2}
					y="-0.95"
					width={w}
					height="1.9"
					rx="0.95"
					fill={state === 'uncovered' ? '#dc3c3d' : state === 'closed' ? '#8ea2ad' : '#0b2a3c'}
				/>
				<text class="guard" text-anchor="middle" dominant-baseline="central">{text}</text>
			</g>
		{/if}
		<text class="stand-name" y="2.55" text-anchor="middle">{stand.name}</text>
	{/snippet}

	{#each facility.stands as stand, i (stand.id)}
		{#if onstandclick}
			<g
				class="stand clickable"
				class:selected={selectedId === stand.id}
				transform="translate({stand.pos.x} {stand.pos.y})"
				role="button"
				tabindex="0"
				aria-label="Stand {stand.code}: {stand.name}"
				onclick={() => onstandclick(stand.id)}
				onkeydown={(e) => {
					if (e.key === 'Enter' || e.key === ' ') {
						e.preventDefault();
						onstandclick(stand.id);
					}
				}}
			>
				{@render standBody(stand, i)}
			</g>
		{:else}
			<g class="stand" transform="translate({stand.pos.x} {stand.pos.y})">
				{@render standBody(stand, i)}
			</g>
		{/if}
	{/each}

	{@render children?.()}
</svg>

<style>
	.pool-map {
		width: 100%;
		height: 100%;
		display: block;
		user-select: none;
		-webkit-user-select: none;
	}
	.shape-label {
		font-size: 0.95px;
		font-weight: 600;
		fill: rgb(10 74 95 / 0.65);
		pointer-events: none;
	}
	.break-room text {
		font-size: 0.8px;
		font-weight: 650;
		fill: #35505f;
	}
	.stand .code {
		font-size: 1.25px;
		font-weight: 800;
		pointer-events: none;
	}
	.stand .guard {
		font-size: 0.95px;
		font-weight: 700;
		fill: #fff;
		pointer-events: none;
	}
	.stand .stand-name {
		font-size: 0.82px;
		font-weight: 650;
		fill: #0b2a3c;
		paint-order: stroke;
		stroke: rgb(255 255 255 / 0.85);
		stroke-width: 0.35px;
		pointer-events: none;
	}
	.stand.clickable {
		cursor: pointer;
	}
	.stand:focus-visible {
		outline: none;
	}
	.stand:focus-visible circle {
		stroke: #1fa6c9;
	}
	.arrow {
		opacity: 0.85;
		stroke-dasharray: 0.9 0.5;
		animation: flow 1.2s linear infinite;
	}
	.pulse {
		animation: pulse 1.6s ease-in-out infinite;
		transform-origin: center;
	}
	@keyframes flow {
		to {
			stroke-dashoffset: -1.4;
		}
	}
	@keyframes pulse {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.25;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.arrow,
		.pulse {
			animation: none;
		}
	}
</style>
