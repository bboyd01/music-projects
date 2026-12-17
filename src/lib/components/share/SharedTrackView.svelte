<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Check from '@lucide/svelte/icons/check';
	import TrackIcon from '../TrackIcon.svelte';
	import CommentBody from '../comments/CommentBody.svelte';
	import InspirationList from '../inspirations/InspirationList.svelte';
	import SharePlayer from './SharePlayer.svelte';
	import { formatTime, relativeTime } from '#lib/time.ts';
	import type { SharedTrack } from '#lib/server/share-view.ts';

	let { view }: { view: SharedTrack } = $props();

	let player = $state<SharePlayer>();
	/** Timestamps play from that moment when the audio is shared. */
	const canSeek = $derived(!!view.audio);
	const noop = () => {};
	const todoCount = $derived(view.checklists?.reduce((n, l) => n + l.todos.length, 0) ?? 0);
</script>

<svelte:head>
	<title>{view.track.title} · Shared</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

{#snippet stamp(sec: number)}
	{#if canSeek}
		<button type="button" class="ts-chip" title="Play from here" onclick={() => player?.seek(sec)}>{formatTime(sec)}</button>
	{:else}
		<span class="ts-chip">{formatTime(sec)}</span>
	{/if}
{/snippet}

<div class="mx-auto max-w-5xl px-4 pt-8 pb-16 sm:px-8 md:pt-12">
	{#if view.backHref}
		<a href={view.backHref} class="mb-4 inline-flex items-center gap-1.5 text-[14px] text-fg-3 hover:text-fg-2"><ArrowLeft size={14} /> {view.projectName}</a>
	{:else}
		<p class="eyebrow mb-3">{view.projectName}</p>
	{/if}
	<header class="enter mb-8 flex items-center gap-3 sm:gap-4">
		<span class="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-hover text-fg-2"><TrackIcon icon={view.track.icon ?? 'note'} size={22} /></span>
		<h1 class="serif min-w-0 text-3xl leading-tight sm:text-4xl">{view.track.title}</h1>
	</header>

	<div class="grid gap-8 {view.comments ? 'lg:grid-cols-2' : ''}">
		<div class="min-w-0 space-y-8">
			{#if view.options.audio}
				<section class="enter">
					<h2 class="section-title mb-3">Audio</h2>
					{#if view.audio}
						<SharePlayer bind:this={player} src={view.audio.url} peaks={view.audio.peaks} duration={view.audio.duration} />
					{:else}
						<p class="text-fg-3">No audio yet.</p>
					{/if}
				</section>
			{/if}

			{#if view.description !== null}
				<section class="enter">
					<h2 class="section-title mb-3">Description</h2>
					<p class="whitespace-pre-wrap text-fg-2">{view.description || '—'}</p>
				</section>
			{/if}

			{#if view.checklists}
				<section class="enter">
					<h2 class="section-title mb-3">Todo</h2>
					<div class="card space-y-4 p-4">
						{#each view.checklists as list (list.id)}
							<div>
								{#if view.checklists.length > 1}<h3 class="eyebrow mb-2">{list.title}</h3>{/if}
								<ul class="space-y-1.5">
									{#each list.todos as t (t.id)}
										<li class="flex items-start gap-2.5">
											<span
												class="mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border {t.done ? 'border-accent bg-accent text-on-accent' : 'border-line-strong'}"
												role="img"
												aria-label={t.done ? 'Done' : 'Not done'}
											>
												{#if t.done}<Check size={12} strokeWidth={3} />{/if}
											</span>
											<span class="min-w-0 flex-1 text-[14.5px] {t.done ? 'text-fg-3 line-through' : ''}">{t.text}</span>
											{#if t.timestampSec != null}{@render stamp(t.timestampSec)}{/if}
										</li>
									{/each}
								</ul>
							</div>
						{/each}
						{#if !todoCount}<p class="text-[14px] text-fg-3">Nothing to do.</p>{/if}
					</div>
				</section>
			{/if}
		</div>

		{#if view.comments}
			<section class="enter min-w-0">
				<h2 class="section-title mb-3">Comments <span class="tabular ml-1 font-normal text-fg-3">{view.comments.length || ''}</span></h2>
				<div class="card scroll-thin max-h-[min(70dvh,760px)] space-y-4 overflow-y-auto p-4">
					{#each view.comments as c (c.id)}
						<article class={c.resolved ? 'opacity-60' : ''}>
							<header class="mb-1 flex flex-wrap items-center gap-2 text-[13px]">
								<span class="font-semibold">{c.author.name}</span>
								<span class="text-fg-3">{relativeTime(c.createdAt)}</span>
								{#if c.timestampSec != null}{@render stamp(c.timestampSec)}{/if}
								{#if c.resolved}<span class="chip h-5 text-[12px]">Resolved</span>{/if}
							</header>
							<CommentBody body={c.body} />
						</article>
					{:else}
						<p class="text-[14px] text-fg-3">No comments yet.</p>
					{/each}
				</div>
			</section>
		{/if}
	</div>

	{#if view.inspirations}
		<section class="enter mt-10">
			<h2 class="section-title mb-3">Inspirations</h2>
			{#if view.inspirations.length}
				<InspirationList items={view.inspirations} projectId="" trackId={view.track.id} canEdit={false} onchange={noop} />
			{:else}
				<p class="text-fg-3">No inspirations yet.</p>
			{/if}
		</section>
	{/if}

	<p class="mt-14 text-center text-[13px] text-fg-3">Shared from Music Projects · view and listen only</p>
</div>
