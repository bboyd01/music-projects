<script lang="ts">
	import Link from '@lucide/svelte/icons/link';
	import Modal from '../Modal.svelte';
	import { api } from '#lib/api.ts';
	import { toast } from '#lib/state/ui.svelte.ts';

	let {
		open = $bindable(false),
		kind,
		id
	}: {
		open?: boolean;
		kind: 'track' | 'project';
		/** The track's or project's id. */
		id: string;
	} = $props();

	const sections = [
		{ key: 'audio', label: 'Audio' },
		{ key: 'description', label: 'Description' },
		{ key: 'todos', label: 'Todo' },
		{ key: 'comments', label: 'Comments' },
		{ key: 'inspirations', label: 'Inspirations' }
	] as const;
	type Key = (typeof sections)[number]['key'];

	let chosen = $state<Record<Key, boolean>>({ audio: true, description: true, todos: true, comments: true, inspirations: true });
	let busy = $state(false);
	let fallbackUrl = $state('');
	let active = $state<number | null>(null);

	const query = $derived(kind === 'track' ? `trackId=${id}` : `projectId=${id}`);
	const any = $derived(Object.values(chosen).some(Boolean));

	// Fresh dialog each time: everything checked, and the current link count.
	$effect(() => {
		if (!open) return;
		chosen = { audio: true, description: true, todos: true, comments: true, inspirations: true };
		fallbackUrl = '';
		active = null;
		api<{ count: number }>('GET', `/api/share?${query}`, undefined, { quiet: true }).then(
			(r) => (active = r.count),
			() => {}
		);
	});

	async function copyLink() {
		busy = true;
		const body = { [kind === 'track' ? 'trackId' : 'projectId']: id, options: chosen };
		const link = api<{ url: string }>('POST', '/api/share', body).then((r) => r.url);
		try {
			// Safari only allows clipboard writes started by the click itself, so hand it the pending link.
			if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
				await navigator.clipboard.write([new ClipboardItem({ 'text/plain': link.then((u) => new Blob([u], { type: 'text/plain' })) })]);
			} else {
				await navigator.clipboard.writeText(await link);
			}
			toast('Link copied!');
			open = false;
		} catch {
			// Link made but the clipboard refused (or the request failed, already toasted).
			const url = await link.catch(() => '');
			if (url) {
				fallbackUrl = url;
				toast('Couldn’t copy automatically. Copy the link below.');
			}
		} finally {
			busy = false;
		}
	}

	async function revokeAll() {
		const what = kind === 'track' ? 'this track' : 'this project and all of its tracks';
		if (!confirm(`Turn off every share link for ${what}? Anyone using them loses access.`)) return;
		const r = await api<{ revoked: number }>('DELETE', `/api/share?${query}`);
		active = 0;
		fallbackUrl = '';
		toast(r.revoked ? `Turned off ${r.revoked} ${r.revoked === 1 ? 'link' : 'links'}` : 'No links to turn off');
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
		<input
			class="input mt-4 font-mono text-[13px]"
			readonly
			value={fallbackUrl}
			aria-label="Share link"
			onfocus={(e) => e.currentTarget.select()}
		/>
	{/if}

	{#snippet footer()}
		<div class="flex w-full flex-col gap-3">
			<div class="flex justify-end gap-2">
				<button type="button" class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button>
				<button type="button" class="btn btn-primary" disabled={busy || !any} onclick={copyLink}><Link size={15} /> {busy ? 'Copying…' : 'Copy Link'}</button>
			</div>
			<div class="flex items-center justify-between gap-3 border-t border-line pt-3">
				<p class="text-[13px] text-fg-3">
					{#if active === null}&nbsp;{:else if active === 0}No active links{:else}{active} active {active === 1 ? 'link' : 'links'}{/if}
					{#if kind === 'project' && active}<span class="block">Includes links to its tracks</span>{/if}
				</p>
				<button type="button" class="btn btn-danger h-8 px-2.5 text-[13.5px]" disabled={!active} onclick={revokeAll}>Revoke all sharing</button>
			</div>
		</div>
	{/snippet}
</Modal>
