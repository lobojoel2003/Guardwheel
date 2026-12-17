<script lang="ts">
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import PoolMap from '#lib/components/PoolMap.svelte';
	import { clamp, nextCode, pointInPolygon, rectangle, snap } from '#lib/domain/geometry.ts';
	import { newId } from '#lib/domain/ids.ts';
	import { CERT } from '#lib/domain/rules.ts';
	import type { ID, Point, ShapeKind } from '#lib/domain/types.ts';
	import { store } from '#lib/state/store.svelte.ts';
	import { standColor, standInk } from '#lib/ui/colors.ts';

	type Mode = 'select' | 'stand' | 'shape' | 'zone' | 'room';
	type Selection = { kind: 'stand'; id: ID } | { kind: 'shape'; id: ID } | null;
	type Drag =
		| { kind: 'stand'; id: ID }
		| { kind: 'vertex'; owner: 'shape' | 'zone'; id: ID; index: number }
		| { kind: 'room' }
		| null;

	const f = $derived(store.facility);
	let mode = $state<Mode>('select');
	let selection = $state<Selection>(null);
	let draft = $state<Point[]>([]);
	let hover = $state<Point | null>(null);
	let drag: Drag = null;
	let svg = $state<SVGSVGElement | null>(null);

	const selectedStand = $derived.by(() => {
		const sel = selection;
		return sel?.kind === 'stand' ? f.stands.find((s) => s.id === sel.id) : undefined;
	});
	const selectedShape = $derived.by(() => {
		const sel = selection;
		return sel?.kind === 'shape' ? f.shapes.find((s) => s.id === sel.id) : undefined;
	});

	const tools: { mode: Mode; icon: IconName; label: string; hint: string }[] = [
		{
			mode: 'select',
			icon: 'cursor',
			label: 'Select',
			hint: 'Drag stands, the guard room and corner handles.'
		},
		{
			mode: 'stand',
			icon: 'pin',
			label: 'Add stand',
			hint: 'Click where the lifeguard chair stands.'
		},
		{
			mode: 'shape',
			icon: 'polygon',
			label: 'Draw pool',
			hint: 'Click each corner. Click the first corner or press Enter to finish.'
		},
		{
			mode: 'zone',
			icon: 'pen',
			label: 'Draw zone',
			hint: 'Click the corners of the selected stand’s zone of surveillance.'
		},
		{ mode: 'room', icon: 'home', label: 'Guard room', hint: 'Click where relieved guards rest.' }
	];

	function toFacility(event: PointerEvent | MouseEvent): Point | null {
		if (!svg) return null;
		const ctm = svg.getScreenCTM();
		if (!ctm) return null;
		const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
		return { x: clamp(snap(p.x), 0, f.width), y: clamp(snap(p.y), 0, f.height) };
	}

	function hitStand(p: Point): ID | null {
		let best: ID | null = null;
		let bestD = 2;
		for (const s of f.stands) {
			const d = Math.hypot(s.pos.x - p.x, s.pos.y - p.y);
			if (d < bestD) {
				bestD = d;
				best = s.id;
			}
		}
		return best;
	}

	function hitVertex(p: Point): Drag {
		const near = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y) < 1.1;
		if (selectedShape) {
			const index = selectedShape.points.findIndex(near);
			if (index >= 0) return { kind: 'vertex', owner: 'shape', id: selectedShape.id, index };
		}
		if (selectedStand) {
			const index = selectedStand.zone.findIndex(near);
			if (index >= 0) return { kind: 'vertex', owner: 'zone', id: selectedStand.id, index };
		}
		return null;
	}

	function finishDraft() {
		if (draft.length < 3) return;
		if (mode === 'shape') {
			const shape = {
				id: newId('shape'),
				name: `Pool ${f.shapes.length + 1}`,
				kind: 'pool' as ShapeKind,
				points: draft
			};
			f.shapes.push(shape);
			selection = { kind: 'shape', id: shape.id };
		} else if (mode === 'zone' && selectedStand) {
			selectedStand.zone = draft;
		}
		draft = [];
		mode = 'select';
	}

	function onpointerdown(event: PointerEvent) {
		const p = toFacility(event);
		if (!p) return;
		if (mode === 'select') {
			const vertex = hitVertex(p);
			if (vertex) {
				drag = vertex;
			} else if (Math.hypot(f.breakRoom.x - p.x, f.breakRoom.y - p.y) < 2 && !hitStand(p)) {
				drag = { kind: 'room' };
			} else {
				const standId = hitStand(p);
				if (standId) {
					selection = { kind: 'stand', id: standId };
					drag = { kind: 'stand', id: standId };
				} else {
					const shape = [...f.shapes].reverse().find((s) => pointInPolygon(p, s.points));
					selection = shape ? { kind: 'shape', id: shape.id } : null;
				}
			}
			if (drag) (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
		} else if (mode === 'stand') {
			const code = nextCode(f.stands.map((s) => s.code));
			const stand = {
				id: newId('stand'),
				name: `Stand ${code}`,
				code,
				pos: p,
				zone: [],
				requiredCerts: [CERT.lifeguard],
				openFrom: null,
				openUntil: null,
				notes: ''
			};
			f.stands.push(stand);
			f.wheelOrder.push(stand.id);
			f.closureOrder.unshift(stand.id);
			selection = { kind: 'stand', id: stand.id };
			mode = 'select';
		} else if (mode === 'shape' || mode === 'zone') {
			if (draft.length >= 3 && Math.hypot(draft[0].x - p.x, draft[0].y - p.y) < 1.2) finishDraft();
			else draft = [...draft, p];
		} else if (mode === 'room') {
			f.breakRoom = p;
			mode = 'select';
		}
	}

	function onpointermove(event: PointerEvent) {
		const p = toFacility(event);
		hover = p;
		if (!p || !drag) return;
		if (drag.kind === 'stand') {
			const id = drag.id;
			const stand = f.stands.find((s) => s.id === id);
			if (stand) stand.pos = p;
		} else if (drag.kind === 'room') {
			f.breakRoom = p;
		} else {
			const d = drag;
			const points =
				d.owner === 'shape'
					? f.shapes.find((s) => s.id === d.id)?.points
					: f.stands.find((s) => s.id === d.id)?.zone;
			if (points) points[d.index] = p;
		}
	}

	function onpointerup() {
		drag = null;
	}

	function removeSelected() {
		if (selection?.kind === 'stand') {
			const id = selection.id;
			if (!confirm(`Delete stand ${selectedStand?.name}? Plans that used it will need rebuilding.`))
				return;
			f.stands = f.stands.filter((s) => s.id !== id);
			f.wheelOrder = f.wheelOrder.filter((x) => x !== id);
			f.closureOrder = f.closureOrder.filter((x) => x !== id);
		} else if (selection?.kind === 'shape') {
			const id = selection.id;
			f.shapes = f.shapes.filter((s) => s.id !== id);
		}
		selection = null;
	}

	function onkeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('input, select, textarea')) return;
		if (event.key === 'Escape') {
			draft = [];
			mode = 'select';
		} else if (event.key === 'Enter' && draft.length >= 3) {
			finishDraft();
		} else if ((event.key === 'Delete' || event.key === 'Backspace') && selection) {
			event.preventDefault();
			removeSelected();
		}
	}

	function move(list: ID[], index: number, delta: number) {
		const j = index + delta;
		if (j < 0 || j >= list.length) return;
		[list[index], list[j]] = [list[j], list[index]];
	}

	const wheel = $derived(f.wheelOrder.filter((id) => f.stands.some((s) => s.id === id)));
	const closure = $derived([
		...f.stands.filter((s) => !f.closureOrder.includes(s.id)).map((s) => s.id),
		...f.closureOrder.filter((id) => f.stands.some((s) => s.id === id))
	]);

	$effect(() => {
		// Keep the order lists complete when stands are added elsewhere (e.g. imports).
		const ids = f.stands.map((s) => s.id);
		const missing = ids.filter((id) => !f.wheelOrder.includes(id));
		if (missing.length) f.wheelOrder.push(...missing);
	});

	function toggleCert(certId: ID, on: boolean) {
		if (!selectedStand) return;
		selectedStand.requiredCerts = on
			? [...new Set([...selectedStand.requiredCerts, certId])]
			: selectedStand.requiredCerts.filter((c) => c !== certId);
	}

	const draftPath = $derived(
		draft.length
			? draft.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ') +
					(hover && mode !== 'select' ? ` L ${hover.x} ${hover.y}` : '')
			: ''
	);
	const hint = $derived(tools.find((t) => t.mode === mode)?.hint ?? '');
</script>

<svelte:window {onkeydown} />

<div class="page">
	<header class="page-head">
		<div>
			<div class="eyebrow">Pool &amp; stands</div>
			<h1>{f.name}</h1>
			<p>
				Draw the pool, place each lifeguard stand, outline its zone of surveillance and mark the
				certifications it needs. Distances on the drawing steer guards to short walks between
				stands.
			</p>
		</div>
	</header>

	<section class="editor">
		<div class="card flush canvas-card">
			<div class="toolbar" role="toolbar" aria-label="Drawing tools">
				{#each tools as tool (tool.mode)}
					<button
						type="button"
						class:on={mode === tool.mode}
						aria-pressed={mode === tool.mode}
						disabled={tool.mode === 'zone' && !selectedStand}
						onclick={() => {
							mode = tool.mode;
							draft = [];
						}}
					>
						<Icon name={tool.icon} size={17} />
						{tool.label}
					</button>
				{/each}
				<span class="spacer"></span>
				{#if draft.length >= 3}
					<button type="button" class="finish" onclick={finishDraft}>
						<Icon name="check" size={17} /> Finish
					</button>
				{/if}
			</div>
			<p class="hint">
				{hint}{#if hover}
					<span class="tabular muted">· {hover.x.toFixed(1)} m, {hover.y.toFixed(1)} m</span>{/if}
			</p>
			<div
				class="canvas"
				style="--ratio: {f.width + 3} / {f.height + 3}"
				class:crosshair={mode !== 'select'}
				role="application"
				aria-label="Facility drawing"
				{onpointerdown}
				{onpointermove}
				{onpointerup}
				onpointerleave={() => (hover = null)}
				ondblclick={finishDraft}
			>
				<PoolMap
					facility={f}
					bind:svg
					selectedId={selectedStand?.id ?? null}
					title="Facility drawing"
				>
					{#if selectedShape}
						<path
							d={selectedShape.points.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ') +
								' Z'}
							fill="none"
							stroke="#0b2a3c"
							stroke-width="0.18"
							stroke-dasharray="0.6 0.4"
						/>
						{#each selectedShape.points as p, i (i)}
							<rect
								x={p.x - 0.45}
								y={p.y - 0.45}
								width="0.9"
								height="0.9"
								rx="0.15"
								fill="#fff"
								stroke="#0b2a3c"
								stroke-width="0.14"
								class="handle"
							/>
						{/each}
					{/if}
					{#if selectedStand}
						{#each selectedStand.zone as p, i (i)}
							<circle
								cx={p.x}
								cy={p.y}
								r="0.5"
								fill="#fff"
								stroke={standColor(f.stands.indexOf(selectedStand))}
								stroke-width="0.18"
								class="handle"
							/>
						{/each}
					{/if}
					{#if draft.length}
						<path
							d={draftPath}
							fill="none"
							stroke="#e5383b"
							stroke-width="0.2"
							stroke-dasharray="0.5 0.3"
						/>
						{#each draft as p, i (i)}
							<circle
								cx={p.x}
								cy={p.y}
								r={i === 0 ? 0.55 : 0.35}
								fill={i === 0 ? '#e5383b' : '#fff'}
								stroke="#e5383b"
								stroke-width="0.14"
							/>
						{/each}
					{/if}
				</PoolMap>
			</div>
		</div>

		<aside class="panel">
			{#if selectedStand}
				{@const index = f.stands.indexOf(selectedStand)}
				<div class="card">
					<div class="card-head">
						<div class="row">
							<span class="chip big" style="background:{standColor(index)};color:{standInk(index)}">
								{selectedStand.code}
							</span>
							<h2>Stand</h2>
						</div>
						<button
							class="icon-btn"
							type="button"
							aria-label="Delete stand"
							onclick={removeSelected}
						>
							<Icon name="trash" size={18} />
						</button>
					</div>
					<div class="fields">
						<div class="two">
							<label class="field">
								<span>Name</span><input class="input" bind:value={selectedStand.name} />
							</label>
							<label class="field code">
								<span>Code</span><input
									class="input"
									maxlength="3"
									bind:value={selectedStand.code}
								/>
							</label>
						</div>
						<fieldset class="field">
							<legend class="label">Required certifications</legend>
							<div class="certs">
								{#each store.data.certTypes as cert (cert.id)}
									<label class="check">
										<input
											type="checkbox"
											checked={selectedStand.requiredCerts.includes(cert.id)}
											onchange={(e) => toggleCert(cert.id, e.currentTarget.checked)}
										/>
										{cert.name}
									</label>
								{/each}
							</div>
						</fieldset>
						<label class="check">
							<input
								type="checkbox"
								checked={selectedStand.openFrom === null && selectedStand.openUntil === null}
								onchange={(e) => {
									if (!selectedStand) return;
									if (e.currentTarget.checked) {
										selectedStand.openFrom = null;
										selectedStand.openUntil = null;
									} else {
										selectedStand.openFrom = '12:00';
										selectedStand.openUntil = '17:00';
									}
								}}
							/>
							Open whenever the pool is open
						</label>
						{#if selectedStand.openFrom !== null || selectedStand.openUntil !== null}
							<div class="two">
								<label class="field">
									<span>Opens</span><input
										class="input"
										type="time"
										bind:value={selectedStand.openFrom}
									/>
								</label>
								<label class="field">
									<span>Closes</span><input
										class="input"
										type="time"
										bind:value={selectedStand.openUntil}
									/>
								</label>
							</div>
						{/if}
						<div class="field">
							<span>Zone of surveillance</span>
							<div class="row">
								<button
									class="btn small"
									type="button"
									onclick={() => {
										mode = 'zone';
										draft = [];
									}}
								>
									<Icon name="pen" size={15} />
									{selectedStand.zone.length ? 'Redraw' : 'Draw'} zone
								</button>
								{#if f.shapes.length}
									<select
										class="select small-select"
										aria-label="Copy a pool outline as the zone"
										onchange={(e) => {
											const shape = f.shapes.find((s) => s.id === e.currentTarget.value);
											if (shape && selectedStand)
												selectedStand.zone = shape.points.map((p) => ({ ...p }));
											e.currentTarget.value = '';
										}}
									>
										<option value="">Copy outline…</option>
										{#each f.shapes as shape (shape.id)}<option value={shape.id}>
												{shape.name}
											</option>{/each}
									</select>
								{/if}
							</div>
						</div>
						<label class="field">
							<span>Notes</span><textarea
								class="textarea"
								bind:value={selectedStand.notes}
								placeholder="Scanning notes, hazards, equipment at this stand"></textarea>
						</label>
					</div>
				</div>
			{:else if selectedShape}
				<div class="card">
					<div class="card-head">
						<h2>Pool outline</h2>
						<button
							class="icon-btn"
							type="button"
							aria-label="Delete outline"
							onclick={removeSelected}
						>
							<Icon name="trash" size={18} />
						</button>
					</div>
					<div class="fields">
						<label class="field">
							<span>Name</span><input class="input" bind:value={selectedShape.name} />
						</label>
						<label class="field">
							<span>Kind</span>
							<select class="select" bind:value={selectedShape.kind}>
								<option value="pool">Pool</option>
								<option value="deep">Deep water</option>
								<option value="shallow">Shallow / zero depth</option>
								<option value="feature">Feature (slide, spray pad)</option>
							</select>
						</label>
						<p class="muted small">Drag the square handles to move corners.</p>
					</div>
				</div>
			{:else}
				<div class="card">
					<div class="card-head"><h2>Facility</h2></div>
					<div class="fields">
						<label class="field">
							<span>Name</span><input class="input" bind:value={f.name} />
						</label>
						<label class="field">
							<span>Address</span><input class="input" bind:value={f.address} />
						</label>
						<div class="two">
							<label class="field">
								<span>Width (m)</span><input
									class="input"
									type="number"
									min="10"
									max="200"
									bind:value={f.width}
								/>
							</label>
							<label class="field">
								<span>Depth (m)</span><input
									class="input"
									type="number"
									min="10"
									max="200"
									bind:value={f.height}
								/>
							</label>
						</div>
						<button
							class="btn small"
							type="button"
							onclick={() => {
								f.shapes.push({
									id: newId('shape'),
									name: `Pool ${f.shapes.length + 1}`,
									kind: 'pool',
									points: rectangle(2, 2, Math.min(25, f.width - 4), Math.min(12, f.height - 4))
								});
							}}
						>
							<Icon name="plus" size={15} /> Add a 25 m rectangle
						</button>
						<p class="muted small">Select a stand or outline on the drawing to edit it.</p>
					</div>
				</div>
			{/if}

			<div class="card">
				<div class="card-head">
					<div>
						<h2>Rotation order</h2>
						<p>Guards push forward through stands in this order.</p>
					</div>
				</div>
				<ol class="order">
					{#each wheel as id, i (id)}
						{@const stand = f.stands.find((s) => s.id === id)}
						{@const idx = f.stands.findIndex((s) => s.id === id)}
						<li>
							<span class="num tabular">{i + 1}</span>
							<span class="chip" style="background:{standColor(idx)};color:{standInk(idx)}">
								{stand?.code}
							</span>
							<button
								class="link"
								type="button"
								onclick={() => (selection = { kind: 'stand', id })}
							>
								{stand?.name}
							</button>
							<button
								class="icon-btn"
								type="button"
								aria-label="Move {stand?.name} earlier"
								disabled={i === 0}
								onclick={() => move(f.wheelOrder, f.wheelOrder.indexOf(id), -1)}
							>
								<Icon name="up" size={16} />
							</button>
							<button
								class="icon-btn"
								type="button"
								aria-label="Move {stand?.name} later"
								disabled={i === wheel.length - 1}
								onclick={() => move(f.wheelOrder, f.wheelOrder.indexOf(id), 1)}
							>
								<Icon name="down" size={16} />
							</button>
						</li>
					{/each}
				</ol>
			</div>

			<div class="card">
				<div class="card-head">
					<div>
						<h2>Closure order</h2>
						<p>When short-staffed, close the first zone first. The last stays open longest.</p>
					</div>
				</div>
				<ol class="order">
					{#each closure as id, i (id)}
						{@const stand = f.stands.find((s) => s.id === id)}
						{@const idx = f.stands.findIndex((s) => s.id === id)}
						<li>
							<span class="num tabular">{i + 1}</span>
							<span class="chip" style="background:{standColor(idx)};color:{standInk(idx)}">
								{stand?.code}
							</span>
							<span class="grow">{stand?.name}</span>
							<button
								class="icon-btn"
								type="button"
								aria-label="Close {stand?.name} sooner"
								disabled={i === 0}
								onclick={() => {
									f.closureOrder = [...closure];
									move(f.closureOrder, i, -1);
								}}
							>
								<Icon name="up" size={16} />
							</button>
							<button
								class="icon-btn"
								type="button"
								aria-label="Close {stand?.name} later"
								disabled={i === closure.length - 1}
								onclick={() => {
									f.closureOrder = [...closure];
									move(f.closureOrder, i, 1);
								}}
							>
								<Icon name="down" size={16} />
							</button>
						</li>
					{/each}
				</ol>
			</div>
		</aside>
	</section>
</div>

<style>
	.editor {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 360px;
		gap: 18px;
		align-items: start;
	}
	@media (max-width: 1100px) {
		.editor {
			grid-template-columns: 1fr;
		}
	}
	.canvas-card {
		position: sticky;
		top: 16px;
	}
	.toolbar {
		display: flex;
		gap: 6px;
		padding: 10px;
		border-bottom: 1px solid var(--line);
		flex-wrap: wrap;
		background: var(--surface-2);
	}
	.toolbar button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		border: 1px solid transparent;
		background: transparent;
		padding: 7px 11px;
		border-radius: 9px;
		font-weight: 650;
		font-size: 0.86rem;
		cursor: pointer;
		color: var(--ink-2);
	}
	.toolbar button:hover:not(:disabled) {
		background: var(--surface);
		border-color: var(--line);
	}
	.toolbar button.on {
		background: var(--ink);
		color: #fff;
	}
	.toolbar button:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}
	.toolbar .finish {
		background: var(--red);
		color: #fff;
	}
	.hint {
		font-size: 0.84rem;
		color: var(--ink-2);
		padding: 8px 14px 0;
		min-height: 30px;
	}
	.canvas {
		aspect-ratio: var(--ratio, 50 / 34);
		padding: 6px 10px 12px;
		touch-action: none;
	}
	.canvas.crosshair {
		cursor: crosshair;
	}
	.canvas :global(.handle) {
		cursor: grab;
	}
	.panel {
		display: grid;
		gap: 16px;
	}
	.fields {
		display: grid;
		gap: 12px;
	}
	.two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}
	.two .code {
		max-width: 100px;
	}
	fieldset {
		border: none;
		padding: 0;
		margin: 0;
	}
	.certs {
		display: grid;
		gap: 6px;
		margin-top: 4px;
	}
	.chip.big {
		min-width: 30px;
		height: 30px;
		font-size: 0.95rem;
	}
	.small-select {
		width: auto;
		min-height: 32px;
		padding: 4px 8px;
		font-size: 0.84rem;
	}
	.order {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 4px;
	}
	.order li {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 4px 4px 4px 8px;
		border-radius: 10px;
		background: var(--surface-2);
		border: 1px solid var(--line);
	}
	.num {
		width: 18px;
		font-size: 0.78rem;
		color: var(--muted);
		font-weight: 700;
	}
	.grow,
	.link {
		flex: 1;
		font-weight: 600;
		font-size: 0.9rem;
	}
	.link {
		border: none;
		background: none;
		text-align: left;
		cursor: pointer;
		padding: 0;
		color: var(--ink);
	}
	.link:hover {
		color: var(--water-700);
		text-decoration: underline;
	}
</style>
