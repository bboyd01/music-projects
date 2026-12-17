<script lang="ts">
	import Table from '@lucide/svelte/icons/table-2';
	import List from '@lucide/svelte/icons/list';
	import Kanban from '@lucide/svelte/icons/square-kanban';
	import Music from '@lucide/svelte/icons/music';
	import TableView from '../tracks/TableView.svelte';
	import ListView from '../tracks/ListView.svelte';
	import BoardView from '../tracks/BoardView.svelte';
	import Canvas from '../inspirations/Canvas.svelte';
	import { formatTime } from '#lib/time.ts';
	import type { SharedProject } from '#lib/server/share-view.ts';

	/** The app's project page, read-only, with only the columns and sections the sharer chose. */
	let { view }: { view: SharedProject } = $props();

	// Board groups by status, so it's offered only when status is shared.
	type Mode = 'table' | 'list' | 'board';
	const views = $derived<{ id: Mode; label: string; icon: typeof Table }[]>([
		{ id: 'table', label: 'Table', icon: Table },
		{ id: 'list', label: 'List', icon: List },
		...(view.options.status ? [{ id: 'board' as const, label: 'Board', icon: Kanban }] : [])
	]);
	let mode = $state<Mode>('table');
	const totalSeconds = $derived(view.tracks.reduce((sum, t) => sum + (t.audio?.duration ?? 0), 0));
	const href = (id: string) => `${view.base}/t/${id}`;
	const noop = () => {};
</script>

<svelte:head>
	<title>{view.project.name} · Music Projects</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="mx-auto max-w-6xl px-4 pt-8 sm:px-8 md:pt-10">
	<header class="enter mb-8">
		<h1 class="serif line-clamp-2 text-4xl leading-tight break-words sm:text-5xl" title={view.project.name}>{view.project.name}</h1>
		{#if view.project.description}<p class="mt-3 max-w-2xl whitespace-pre-wrap text-fg-2">{view.project.description}</p>{/if}
	</header>

	<section aria-labelledby="tracks-heading" class="mb-12">
		<div class="mb-3 flex items-baseline gap-3">
			<h2 id="tracks-heading" class="serif text-2xl">Tracks</h2>
			{#if totalSeconds > 0}<span class="tabular text-[14px] text-fg-2">{formatTime(totalSeconds)} total</span>{/if}
		</div>
		<div class="mb-4 flex flex-wrap items-center gap-2">
			<div class="glass flex rounded-lg p-0.5" role="tablist" aria-label="View">
				{#each views as v (v.id)}
					<button
						type="button"
						role="tab"
						aria-label={v.label}
						aria-selected={mode === v.id}
						class="flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13.5px] font-medium {mode === v.id ? 'bg-hover text-fg' : 'text-fg-3 hover:text-fg-2'}"
						onclick={() => (mode = v.id)}
					>
						<v.icon size={14} />
						<span class="hidden sm:inline">{v.label}</span>
					</button>
				{/each}
			</div>
		</div>

		{#if view.tracks.length === 0}
			<div class="card flex flex-col items-center px-6 py-14 text-center">
				<Music size={26} class="mb-3 text-fg-3" strokeWidth={1.5} />
				<p class="serif text-xl">No tracks yet</p>
			</div>
		{:else if mode === 'table'}
			<TableView tracks={view.tracks} projectId={view.project.id} fields={view.fields} canEdit={false} onpatch={noop} onreorder={noop} trackHref={href} />
		{:else if mode === 'list'}
			<ListView tracks={view.tracks} projectId={view.project.id} fields={view.fields} canEdit={false} onpatch={noop} trackHref={href} />
		{:else}
			<BoardView tracks={view.tracks} projectId={view.project.id} canEdit={false} onpatch={noop} trackHref={href} />
		{/if}
	</section>

	{#if view.inspirations}
		<section aria-labelledby="inspirations-heading">
			<h2 id="inspirations-heading" class="serif mb-3 text-2xl">Inspirations</h2>
			<div class="breakout-wide">
				<Canvas items={view.inspirations} connections={view.connections ?? []} projectId={view.project.id} canEdit={false} />
			</div>
		</section>
	{/if}

	<p class="mt-14 pb-6 text-center text-[13px] text-fg-3">Shared from Music Projects · view and listen only</p>
</div>
