<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Link from '@lucide/svelte/icons/link';
	import Modal from '../Modal.svelte';
	import { api } from '#lib/api.ts';
	import { toast } from '#lib/state/ui.svelte.ts';
	import { shareToken, type ShareOptions } from '#lib/share-link.ts';

	let {
		open = $bindable(false),
		kind,
		id,
		keys
	}: {
		open?: boolean;
		kind: 'track' | 'project';
		/** The track's or project's id. */
		id: string;
		/** Share keys from the page data (editors only). */
		keys: { project: string; track?: string | null };
	} = $props();

	const sections = [
		{ key: 'audio', label: 'Audio' },
		{ key: 'status', label: 'Status' },
		{ key: 'description', label: 'Description' },
		{ key: 'todos', label: 'Todo' },
		{ key: 'comments', label: 'Comments' },
		{ key: 'inspirations', label: 'Inspirations' }
	] as const;
	const all = (): ShareOptions => ({ audio: true, status: true, description: true, todos: true, comments: true, inspirations: true });

	let chosen = $state<ShareOptions>(all());
	let fallbackUrl = $state('');
	const any = $derived(Object.values(chosen).some(Boolean));

	// Fresh dialog each time: everything checked.
	$effect(() => {
		if (!open) return;
		chosen = all();
		fallbackUrl = '';
	});

	async function copyLink() {
		// Built right here from the share keys; the server checks it when the link is opened.
		const url = `${page.url.origin}/s/${shareToken(keys, kind === 'track' ? 't' : 'p', id, chosen)}`;
		try {
			await navigator.clipboard.writeText(url);
			toast('Link copied!');
			open = false;
		} catch {
			fallbackUrl = url;
			toast('Couldn’t copy automatically. Copy the link below.');
		}
	}

	async function revokeAll() {
		const what = kind === 'track' ? 'this track' : 'this project and all of its tracks';
		if (!confirm(`Turn off every share link for ${what}? Anyone using them loses access.`)) return;
		await api('PATCH', kind === 'track' ? `/api/tracks/${id}` : `/api/projects/${id}`, { revokeSharing: true });
		fallbackUrl = '';
		toast('Sharing revoked. Earlier links no longer work.');
		await invalidateAll(); // new keys for any new links
	}
</script>

<Modal bind:open title={kind === 'track' ? 'Share track' : 'Share project'} width={440}>
	<p class="mb-4 text-[14px] text-fg-2">
		Anyone with the link can view {kind === 'track' ? 'this track' : 'every track in this project'}. They can’t change anything or add comments.
	</p>
	<fieldset>
		<legend class="eyebrow mb-2">Show</legend>
		<div class="space-y-1">
			{#each sections as s (s.key)}
				<label class="flex h-9 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-hover">
					<input type="checkbox" class="size-4 accent-[var(--accent)]" bind:checked={chosen[s.key]} />
					<span class="text-[14.5px]">{s.label}</span>
				</label>
			{/each}
		</div>
	</fieldset>
	{#if fallbackUrl}
		<input class="input mt-4 font-mono text-[13px]" readonly value={fallbackUrl} aria-label="Share link" onfocus={(e) => e.currentTarget.select()} />
	{/if}

	{#snippet footer()}
		<div class="flex w-full flex-col gap-3">
			<div class="flex justify-end gap-2">
				<button type="button" class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button>
				<button type="button" class="btn btn-primary" disabled={!any} onclick={copyLink}><Link size={15} /> Copy Link</button>
			</div>
			<div class="flex items-center justify-between gap-3 border-t border-line pt-3">
				<p class="text-[13px] text-fg-3">
					{kind === 'track' ? 'Turns off every link to this track.' : 'Turns off every link to this project and its tracks.'}
				</p>
				<button type="button" class="btn btn-danger h-8 shrink-0 px-2.5 text-[13.5px]" onclick={revokeAll}>Revoke all sharing</button>
			</div>
		</div>
	{/snippet}
</Modal>
