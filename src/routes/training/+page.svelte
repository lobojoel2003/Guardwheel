<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import StatTile from '#lib/components/StatTile.svelte';
	import { newId } from '#lib/domain/ids.ts';
	import { formatDuration, isoDate, shortDate } from '#lib/domain/time.ts';
	import {
		SUGGESTED_TOPICS,
		parseTopics,
		trainingByGuard,
		trainingTotals
	} from '#lib/domain/training.ts';
	import type { TrainingSession } from '#lib/domain/types.ts';
	import { store } from '#lib/state/store.svelte.ts';

	let editing = $state<TrainingSession | null>(null);
	let topicsText = $state('');
	let isNew = $state(false);

	const sessions = $derived([...store.data.training].sort((a, b) => b.date.localeCompare(a.date)));
	const totals = $derived(trainingTotals(store.data.training));
	const activeGuards = $derived(store.guards.filter((g) => g.active));
	const perGuard = $derived(trainingByGuard(store.data.training, activeGuards));

	function startNew() {
		editing = {
			id: newId('tr'),
			date: isoDate(new Date()),
			durationMin: 60,
			topics: [],
			instructor: store.data.settings.preparedBy.split(',')[0] ?? '',
			attendees: activeGuards.map((g) => g.id),
			notes: ''
		};
		topicsText = '';
		isNew = true;
	}

	function startEdit(session: TrainingSession) {
		editing = structuredClone($state.snapshot(session));
		topicsText = session.topics.join(', ');
		isNew = false;
	}

	function save() {
		if (!editing) return;
		editing.topics = parseTopics(topicsText);
		const index = store.data.training.findIndex((s) => s.id === editing!.id);
		if (index >= 0) store.data.training[index] = editing;
		else store.data.training.push(editing);
		editing = null;
	}

	function remove() {
		if (!editing || !confirm('Delete this training session from the log?')) return;
		const id = editing.id;
		store.data.training = store.data.training.filter((s) => s.id !== id);
		editing = null;
	}

	function addTopic(topic: string) {
		const list = parseTopics(topicsText);
		if (!list.includes(topic)) topicsText = [...list, topic].join(', ');
	}

	function toggleAttendee(id: string, on: boolean) {
		if (!editing) return;
		editing.attendees = on
			? [...new Set([...editing.attendees, id])]
			: editing.attendees.filter((a) => a !== id);
	}
</script>

<div class="page">
	<header class="page-head">
		<div>
			<div class="eyebrow">In-service log</div>
			<h1>In-service training</h1>
			<p>
				Record every in-service session and who attended. The log prints at season's end alongside
				the written plan.
			</p>
		</div>
		<button class="btn primary" type="button" onclick={startNew}>
			<Icon name="plus" size={18} /> Log a session
		</button>
	</header>

	<section class="grid-4">
		<StatTile
			label="Sessions"
			value={String(totals.sessions)}
			detail={store.data.settings.season}
			icon="training"
		/>
		<StatTile
			label="Training time"
			value={formatDuration(totals.minutes)}
			detail="Total session length"
			icon="clock"
		/>
		<StatTile
			label="Guard-hours"
			value={(totals.personMinutes / 60).toFixed(1)}
			detail="Session length × attendees"
			icon="users"
		/>
		<StatTile
			label="Average attendance"
			value={totals.averageAttendance.toFixed(1)}
			detail="Guards per session"
			icon="checkCircle"
		/>
	</section>

	<section class="grid-2 cols">
		<div class="card flush">
			<div class="card-head pad"><h2>Sessions</h2></div>
			{#if sessions.length === 0}
				<div class="empty">
					<h3>No sessions logged</h3>
					<button class="btn" type="button" onclick={startNew}>Log the first session</button>
				</div>
			{:else}
				<ul class="sessions">
					{#each sessions as session (session.id)}
						<li>
							<button type="button" onclick={() => startEdit(session)}>
								<div class="date">
									<span class="day tabular">{shortDate(session.date)}</span>
									<span class="muted small">{formatDuration(session.durationMin)}</span>
								</div>
								<div class="body">
									<div class="topics">{session.topics.join(' · ') || 'Untitled session'}</div>
									<div class="muted small">
										{session.instructor ? `Led by ${session.instructor} · ` : ''}{session.attendees
											.length} attended
									</div>
									{#if session.notes}<div class="small note">{session.notes}</div>{/if}
								</div>
								<Icon name="chevronRight" size={18} />
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</div>

		<div class="card flush">
			<div class="card-head pad"><h2>By guard</h2></div>
			<div class="table-wrap">
				<table class="table">
					<thead>
						<tr><th>Guard</th><th>Sessions</th><th>Hours</th><th>Last attended</th></tr>
					</thead>
					<tbody>
						{#each perGuard as row (row.guardId)}
							<tr>
								<td>{store.guardName(row.guardId)}</td>
								<td class="tabular">{row.sessions}</td>
								<td class="tabular">{(row.minutes / 60).toFixed(1)}</td>
								<td class="tabular">
									{#if row.lastDate}{shortDate(row.lastDate)}{:else}<span class="badge warning">
											none yet
										</span>{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	</section>
</div>

<Modal
	open={editing !== null}
	title={isNew ? 'Log a session' : 'Edit session'}
	wide
	onclose={() => (editing = null)}
>
	{#if editing}
		<form
			class="form"
			id="training-form"
			onsubmit={(e) => {
				e.preventDefault();
				save();
			}}
		>
			<div class="form-grid">
				<label class="field">
					<span>Date</span><input class="input" type="date" required bind:value={editing.date} />
				</label>
				<label class="field">
					<span>Length (minutes)</span><input
						class="input"
						type="number"
						min="5"
						step="5"
						required
						bind:value={editing.durationMin}
					/>
				</label>
				<label class="field">
					<span>Instructor</span><input class="input" bind:value={editing.instructor} />
				</label>
			</div>
			<label class="field">
				<span>Topics <span class="hint">(separate with commas)</span></span>
				<textarea
					class="textarea"
					bind:value={topicsText}
					placeholder="e.g. Spinal injury management, CPR/AED with BVM"></textarea>
			</label>
			<div class="suggest">
				{#each SUGGESTED_TOPICS as topic (topic)}
					<button type="button" class="badge" onclick={() => addTopic(topic)}>+ {topic}</button>
				{/each}
			</div>
			<fieldset>
				<legend class="label">Attendees ({editing.attendees.length})</legend>
				<div class="row">
					<button
						type="button"
						class="btn small"
						onclick={() => editing && (editing.attendees = activeGuards.map((g) => g.id))}
					>
						All
					</button>
					<button
						type="button"
						class="btn small"
						onclick={() => editing && (editing.attendees = [])}
					>
						None
					</button>
				</div>
				<div class="attendees">
					{#each store.guards as guard (guard.id)}
						<label class="check">
							<input
								type="checkbox"
								checked={editing.attendees.includes(guard.id)}
								onchange={(e) => toggleAttendee(guard.id, e.currentTarget.checked)}
							/>
							{guard.name}
						</label>
					{/each}
				</div>
			</fieldset>
			<label class="field">
				<span>Notes</span><input
					class="input"
					bind:value={editing.notes}
					placeholder="Drills run, skills checked, follow-ups"
				/>
			</label>
		</form>
	{/if}
	{#snippet actions()}
		{#if !isNew}<button class="btn danger" type="button" onclick={remove}>
				<Icon name="trash" size={16} /> Delete
			</button>{/if}
		<span class="spacer"></span>
		<button class="btn" type="button" onclick={() => (editing = null)}>Cancel</button>
		<button class="btn primary" type="submit" form="training-form">Save session</button>
	{/snippet}
</Modal>

<style>
	.cols {
		grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
		align-items: start;
	}
	@media (max-width: 980px) {
		.cols {
			grid-template-columns: 1fr;
		}
	}
	.pad {
		padding: 18px 20px 4px;
	}
	.sessions {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.sessions li button {
		all: unset;
		box-sizing: border-box;
		width: 100%;
		display: grid;
		grid-template-columns: 110px 1fr auto;
		gap: 14px;
		align-items: center;
		padding: 14px 20px;
		border-top: 1px solid var(--line);
		cursor: pointer;
	}
	.sessions li button:hover {
		background: var(--surface-2);
	}
	.sessions li button:focus-visible {
		outline: 3px solid rgb(31 166 201 / 0.5);
		outline-offset: -3px;
	}
	.date {
		display: grid;
	}
	.day {
		font-weight: 700;
	}
	.topics {
		font-weight: 650;
	}
	.note {
		color: var(--ink-2);
		margin-top: 2px;
	}
	.form {
		display: grid;
		gap: 14px;
	}
	.suggest {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.suggest .badge {
		cursor: pointer;
		height: 26px;
	}
	.suggest .badge:hover {
		background: var(--water-50);
		border-color: var(--water-100);
	}
	fieldset {
		border: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 8px;
	}
	.attendees {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
		gap: 6px;
	}
</style>
