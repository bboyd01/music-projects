<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import SquareCheck from '@lucide/svelte/icons/square-check';
	import TrackIcon from '../TrackIcon.svelte';
	import Canvas from '../inspirations/Canvas.svelte';
	import { formatTime } from '#lib/time.ts';
	import type { SharedProject } from '#lib/server/share-view.ts';

	let { view }: { view: SharedProject } = $props();
	const total = $derived(view.tracks.reduce((s, t) => s + (t.duration ?? 0), 0));
</script>

<svelte:head>
	<title>{view.project.name} · Shared</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="mx-auto max-w-5xl px-4 pt-8 pb-16 sm:px-8 md:pt-12">
	<header class="enter mb-8">
		<p class="eyebrow mb-3">Shared project</p>
		<h1 class="serif text-4xl leading-tight sm:text-5xl">{view.project.name}</h1>
		{#if view.project.description}<p class="mt-3 max-w-2xl whitespace-pre-wrap text-fg-2">{view.project.description}</p>{/if}
	</header>

	<section class="enter">
		<h2 class="section-title mb-3">
			Tracks <span class="tabular ml-1 font-normal text-fg-3">{view.tracks.length}{total ? ` · ${formatTime(total)}` : ''}</span>
		</h2>
		{#if view.tracks.length}
			<ul class="card divide-y divide-line overflow-hidden p-0">
				{#each view.tracks as t, i (t.id)}
					<li>
						<a href="{view.base}/t/{t.id}" class="flex items-center gap-3 px-4 py-3 hover:bg-hover">
							<span class="tabular w-5 text-right text-[13px] text-fg-3">{i + 1}</span>
							<span class="text-fg-2"><TrackIcon icon={t.icon ?? 'note'} size={16} /></span>
							<span class="min-w-0 flex-1 truncate font-medium">{t.title}</span>
							{#if t.commentCount}<span class="hidden items-center gap-1 text-[13px] text-fg-3 sm:flex"><MessageSquare size={13} /> {t.commentCount}</span>{/if}
							{#if t.todoTotal}<span class="hidden items-center gap-1 text-[13px] text-fg-3 sm:flex"><SquareCheck size={13} /> {t.todoDone}/{t.todoTotal}</span>{/if}
							{#if t.duration}<span class="tabular text-[13px] text-fg-3">{formatTime(t.duration)}</span>{/if}
							<ChevronRight size={16} class="text-fg-3" />
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="text-fg-3">No tracks yet.</p>
		{/if}
	</section>

	{#if view.inspirations?.length}
		<section class="enter mt-10">
			<h2 class="section-title mb-3">Inspirations</h2>
			<Canvas items={view.inspirations} connections={view.connections ?? []} projectId="" canEdit={false} />
		</section>
	{/if}

	<p class="mt-14 text-center text-[13px] text-fg-3">Shared from Music Projects · view and listen only</p>
</div>
