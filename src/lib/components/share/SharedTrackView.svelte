<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Headphones from '@lucide/svelte/icons/headphones';
	import IconPicker from '../IconPicker.svelte';
	import StatusSelect from '../StatusSelect.svelte';
	import TrackAudio from '../tracks/TrackAudio.svelte';
	import CommentsPanel from '../comments/CommentsPanel.svelte';
	import TodosPanel from '../todos/TodosPanel.svelte';
	import InspirationList from '../inspirations/InspirationList.svelte';
	import { player } from '#lib/state/player.svelte.ts';
	import type { SharedTrack } from '#lib/server/share-view.ts';

	/** The app's track page, read-only, with only the sections the sharer chose. */
	let { view }: { view: SharedTrack } = $props();
	const t = $derived(view.track);
	const noop = () => {};

	async function listen() {
		const ok = player.current?.id === t.id || (await player.open(view.projectId, t.id));
		if (ok) player.expand();
	}
</script>

<svelte:head>
	<title>{t.title} · Music Projects</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="mx-auto max-w-6xl px-4 pt-8 sm:px-8 md:pt-10">
	{#if view.backHref}
		<a href={view.backHref} class="mb-4 inline-flex items-center gap-1.5 text-[14px] text-fg-3 hover:text-fg-2"><ArrowLeft size={14} /> {view.projectName}</a>
	{:else}
		<p class="eyebrow mb-4">{view.projectName}</p>
	{/if}

	<header class="mb-8">
		<div class="flex items-start gap-3 sm:gap-4">
			<IconPicker value={t.icon} disabled onchange={noop} />
			<div class="min-w-0 flex-1">
				<h1 class="serif text-3xl leading-tight sm:text-4xl">{t.title}</h1>
				{#if view.options.status}
					<div class="mt-2.5 flex flex-wrap items-center gap-2"><StatusSelect scope="track" value={t.statusId} disabled onchange={noop} /></div>
				{/if}
			</div>
			{#if view.options.audio}
				<button class="btn btn-accent hidden sm:inline-flex" disabled={!view.audio} title={view.audio ? 'Open the fullscreen player' : 'No audio yet'} onclick={listen}>
					<Headphones size={16} /> Listen
				</button>
			{/if}
		</div>
		{#if view.options.audio}
			<div class="mt-4 sm:hidden">
				<button class="btn btn-accent h-10 w-full" disabled={!view.audio} onclick={listen}><Headphones size={16} /> Listen</button>
			</div>
		{/if}
	</header>

	<div class="grid gap-8 {view.comments ? 'lg:grid-cols-2' : ''}">
		<div class="min-w-0 space-y-8">
			{#if view.options.audio}
				<section class="enter">
					<h3 class="section-title mb-3">Audio</h3>
					<TrackAudio audio={view.audio} trackId={t.id} projectId={view.projectId} canEdit={false} onchange={noop} />
				</section>
			{/if}

			{#if view.description !== null}
				<section class="enter">
					<h3 class="section-title mb-3">Description</h3>
					<p class="whitespace-pre-wrap text-fg-2">{view.description || '—'}</p>
				</section>
			{/if}

			{#if view.checklists}
				<section class="enter">
					<h3 class="section-title mb-3">Todo</h3>
					<div class="card p-4">
						<TodosPanel checklists={view.checklists} trackId={t.id} projectId={view.projectId} canEdit={false} onchange={noop} />
					</div>
				</section>
			{/if}
		</div>

		{#if view.comments}
			<section class="enter min-w-0">
				<h3 class="section-title mb-3">Comments <span class="tabular ml-1 font-normal text-fg-3">{view.comments.length || ''}</span></h3>
				<div class="card p-4">
					<CommentsPanel
						comments={view.comments}
						trackId={t.id}
						projectId={view.projectId}
						members={[]}
						role="viewer"
						readonly
						onchange={noop}
						listClass="max-h-[min(70dvh,760px)]"
					/>
				</div>
			</section>
		{/if}
	</div>

	{#if view.inspirations}
		<section class="enter mt-10">
			<h3 class="section-title mb-3">Inspirations</h3>
			<InspirationList items={view.inspirations} projectId={view.projectId} trackId={t.id} canEdit={false} onchange={noop} />
		</section>
	{/if}

	<p class="mt-14 pb-6 text-center text-[13px] text-fg-3">Shared from Music Projects · view and listen only</p>
</div>
