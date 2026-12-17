<script lang="ts">
	import { onDestroy } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { isoDate, longDate, shortDate } from '#lib/domain/time.ts';
	import { trainingTotals } from '#lib/domain/training.ts';
	import type { AppData } from '#lib/domain/types.ts';
	import { ImportError, parseBackup, serialize } from '#lib/state/persist.ts';
	import { store } from '#lib/state/store.svelte.ts';

	type Doc = 'plan' | 'training' | 'sheet';
	const today = isoDate(new Date());
	const planned = $derived(
		Object.values(store.data.days)
			.filter((d) => d.schedule)
			.map((d) => d.date)
			.sort()
			.reverse()
	);
	let sampleDate = $state<string>('');
	let sheetDate = $state<string>('');
	$effect.pre(() => {
		if (!sampleDate && planned.length) sampleDate = planned[0];
		if (!sheetDate && planned.length) sheetDate = planned.includes(today) ? today : planned[0];
	});

	let busy = $state<Doc | null>(null);
	let previewUrl = $state<string | null>(null);
	let previewName = $state('');
	let message = $state<{ tone: 'good' | 'critical'; text: string } | null>(null);
	let fileInput = $state<HTMLInputElement | null>(null);

	const slug = $derived(
		store.facility.name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '') || 'facility'
	);

	async function generate(kind: Doc): Promise<{ bytes: Uint8Array; name: string }> {
		const data = $state.snapshot(store.data) as AppData;
		const docs = await import('#lib/pdf/documents.ts');
		if (kind === 'plan') {
			return {
				bytes: await docs.buildWrittenPlan(data, { today, sampleDate: sampleDate || null }),
				name: `${slug}-written-plan.pdf`
			};
		}
		if (kind === 'training')
			return {
				bytes: await docs.buildTrainingLog(data, today),
				name: `${slug}-in-service-log.pdf`
			};
		return {
			bytes: await docs.buildRotationSheet(data, sheetDate),
			name: `${slug}-rotation-${sheetDate}.pdf`
		};
	}

	function blobUrl(bytes: Uint8Array): string {
		return URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
	}

	async function download(kind: Doc) {
		busy = kind;
		try {
			const { bytes, name } = await generate(kind);
			const url = blobUrl(bytes);
			const a = document.createElement('a');
			a.href = url;
			a.download = name;
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 10_000);
		} finally {
			busy = null;
		}
	}

	async function preview(kind: Doc) {
		busy = kind;
		try {
			const { bytes, name } = await generate(kind);
			if (previewUrl) URL.revokeObjectURL(previewUrl);
			previewUrl = blobUrl(bytes);
			previewName = name;
		} finally {
			busy = null;
		}
	}

	onDestroy(() => previewUrl && URL.revokeObjectURL(previewUrl));

	function exportBackup() {
		const url = URL.createObjectURL(
			new Blob([serialize($state.snapshot(store.data) as AppData)], { type: 'application/json' })
		);
		const a = document.createElement('a');
		a.href = url;
		a.download = `${slug}-guardwheel-backup-${today}.json`;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 10_000);
		message = {
			tone: 'good',
			text: 'Backup downloaded. Open it on the deck tablet with "Restore from backup".'
		};
	}

	async function importBackup(file: File) {
		try {
			const data = parseBackup(await file.text(), today);
			if (
				!confirm(
					`Replace everything on this device with "${data.facility.name}" from ${file.name}?`
				)
			)
				return;
			store.replaceData(data);
			message = {
				tone: 'good',
				text: `Restored ${data.facility.name}: ${data.guards.length} guards, ${Object.keys(data.days).length} days.`
			};
		} catch (error) {
			message = {
				tone: 'critical',
				text: error instanceof ImportError ? error.message : 'The file could not be read.'
			};
		}
	}

	const training = $derived(trainingTotals(store.data.training));
</script>

<div class="page">
	<header class="page-head">
		<div>
			<div class="eyebrow">Written plan</div>
			<h1>Reports and records</h1>
			<p>
				Print the written staffing and rotation plan your health department asks for, the in-service
				training log, and rotation sheets for the deck clipboard. Everything is generated on this
				device.
			</p>
		</div>
	</header>

	{#if message}
		<div class="message {message.tone}" role="status">
			<Icon name={message.tone === 'good' ? 'checkCircle' : 'alert'} size={18} />
			<span>{message.text}</span>
			<button class="icon-btn" type="button" aria-label="Dismiss" onclick={() => (message = null)}>
				<Icon name="x" size={16} />
			</button>
		</div>
	{/if}

	<section class="docs">
		<article class="card doc">
			<div class="doc-icon plan"><Icon name="reports" size={26} /></div>
			<h2>Written staffing &amp; rotation plan</h2>
			<p class="muted">
				Facility diagram with zones of patron surveillance, station certifications, rotation and
				relief procedures, minimum staffing and closure order, roster, staffing change log and
				sign-off lines.
			</p>
			<label class="field">
				<span>Include the rotation for</span>
				<select class="select" bind:value={sampleDate}>
					<option value="">No sample day</option>
					{#each planned as d (d)}<option value={d}>{longDate(d)}</option>{/each}
				</select>
			</label>
			<div class="row actions">
				<button
					class="btn primary"
					type="button"
					disabled={busy !== null}
					onclick={() => download('plan')}
					data-testid="download-plan"
				>
					<Icon name="download" size={17} />
					{busy === 'plan' ? 'Generating…' : 'Download PDF'}
				</button>
				<button class="btn" type="button" disabled={busy !== null} onclick={() => preview('plan')}>
					Preview
				</button>
			</div>
		</article>

		<article class="card doc">
			<div class="doc-icon training"><Icon name="training" size={26} /></div>
			<h2>In-service training log</h2>
			<p class="muted">
				{training.sessions} sessions, {(training.personMinutes / 60).toFixed(1)} guard-hours this season,
				with attendance and hours per lifeguard.
			</p>
			<div class="row actions">
				<button
					class="btn primary"
					type="button"
					disabled={busy !== null}
					onclick={() => download('training')}
				>
					<Icon name="download" size={17} />
					{busy === 'training' ? 'Generating…' : 'Download PDF'}
				</button>
				<button
					class="btn"
					type="button"
					disabled={busy !== null}
					onclick={() => preview('training')}
				>
					Preview
				</button>
			</div>
		</article>

		<article class="card doc">
			<div class="doc-icon sheet"><Icon name="plan" size={26} /></div>
			<h2>Rotation sheet</h2>
			<p class="muted">
				One landscape page per day: every rotation, relief and break, plus the day's staffing
				changes. A paper backup for the deck.
			</p>
			<label class="field">
				<span>Day</span>
				<select class="select" bind:value={sheetDate} disabled={planned.length === 0}>
					{#if planned.length === 0}<option value="">Build a rotation first</option>{/if}
					{#each planned as d (d)}<option value={d}>{shortDate(d)}</option>{/each}
				</select>
			</label>
			<div class="row actions">
				<button
					class="btn primary"
					type="button"
					disabled={busy !== null || !sheetDate}
					onclick={() => download('sheet')}
				>
					<Icon name="download" size={17} />
					{busy === 'sheet' ? 'Generating…' : 'Download PDF'}
				</button>
				<button
					class="btn"
					type="button"
					disabled={busy !== null || !sheetDate}
					onclick={() => preview('sheet')}
				>
					Preview
				</button>
			</div>
		</article>
	</section>

	{#if previewUrl}
		<section class="card flush preview">
			<div class="card-head pad">
				<h2>{previewName}</h2>
				<button
					class="icon-btn"
					type="button"
					aria-label="Close preview"
					onclick={() => {
						if (previewUrl) URL.revokeObjectURL(previewUrl);
						previewUrl = null;
					}}
				>
					<Icon name="x" />
				</button>
			</div>
			<iframe src={previewUrl} title="PDF preview"></iframe>
		</section>
	{/if}

	<section class="card">
		<div class="card-head">
			<div>
				<h2>Backup and move to a deck tablet</h2>
				<p>
					Guardwheel keeps everything in this browser. Download a backup file, then restore it on
					the tablet (or keep it as a season archive).
				</p>
			</div>
		</div>
		<div class="row">
			<button class="btn" type="button" onclick={exportBackup}>
				<Icon name="download" size={17} /> Download backup
			</button>
			<button class="btn" type="button" onclick={() => fileInput?.click()}>
				<Icon name="upload" size={17} /> Restore from backup
			</button>
			<input
				bind:this={fileInput}
				class="sr-only"
				type="file"
				accept="application/json,.json"
				onchange={(e) => {
					const f = e.currentTarget.files?.[0];
					if (f) void importBackup(f);
					e.currentTarget.value = '';
				}}
			/>
			<span class="spacer"></span>
			<button
				class="btn ghost"
				type="button"
				onclick={() => {
					if (confirm('Load the sample facility? This replaces the data on this device.'))
						store.loadSample();
				}}
			>
				Load sample facility
			</button>
			<button
				class="btn ghost danger-text"
				type="button"
				onclick={() => {
					if (
						confirm(
							'Erase all Guardwheel data on this device? Download a backup first if you need it.'
						)
					)
						store.startFresh();
				}}
			>
				Erase all data
			</button>
		</div>
	</section>
</div>

<style>
	.docs {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 18px;
	}
	@media (max-width: 1100px) {
		.docs {
			grid-template-columns: 1fr;
		}
	}
	.doc {
		display: grid;
		gap: 12px;
		align-content: start;
	}
	.doc p {
		font-size: 0.9rem;
	}
	.doc-icon {
		display: grid;
		place-items: center;
		width: 50px;
		height: 50px;
		border-radius: 14px;
		color: #fff;
	}
	.doc-icon.plan {
		background: var(--ink);
	}
	.doc-icon.training {
		background: var(--water-700);
	}
	.doc-icon.sheet {
		background: var(--red);
	}
	.actions {
		margin-top: 4px;
	}
	.preview iframe {
		width: 100%;
		height: 78vh;
		border: none;
		border-top: 1px solid var(--line);
		background: #525659;
	}
	.pad {
		padding: 14px 20px 0;
	}
	.message {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 14px;
		border-radius: 12px;
		font-weight: 600;
	}
	.message span {
		flex: 1;
	}
	.message.good {
		background: var(--good-50);
		color: var(--good-ink);
	}
	.message.critical {
		background: var(--critical-50);
		color: #9b1c1d;
	}
	.danger-text {
		color: #9b1c1d;
	}
</style>
