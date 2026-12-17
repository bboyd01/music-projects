<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import { solve } from '#lib/pow.ts';

	let { gate, kind, token }: { gate: { c: string; exp: number; sig: string; bits: number }; kind: 'track' | 'project'; token: string } = $props();

	// The button only exists once JavaScript runs, so it isn't in the page's HTML.
	let ready = $state(false);
	let busy = $state(false);
	let failed = $state('');
	onMount(() => (ready = true));

	async function enter() {
		busy = true;
		failed = '';
		try {
			const nonce = await solve(gate.c, gate.bits);
			const res = await fetch(`/s/${token}/enter`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ c: gate.c, exp: gate.exp, sig: gate.sig, nonce })
			});
			if (!res.ok) throw new Error();
			await invalidateAll();
		} catch {
			failed = 'That didn’t work. Reload the page and try again.';
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Shared with you · Music Projects</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="flex min-h-dvh items-center justify-center p-6">
	<div class="enter w-full max-w-sm text-center">
		<p class="eyebrow mb-3">Music Projects</p>
		<h1 class="serif mb-3 text-4xl">Welcome</h1>
		<p class="mb-8 text-fg-2">Someone shared a {kind === 'track' ? 'track' : 'project'} with you. No account needed.</p>
		<div class="glass-blur rounded-2xl p-5">
			{#if ready}
				<button class="btn btn-primary h-11 w-full text-[15px]" disabled={busy} onclick={enter}>
					{#if busy}Opening…{:else}View {kind === 'track' ? 'the track' : 'the project'} <ArrowRight size={16} />{/if}
				</button>
				{#if failed}<p class="mt-3 text-[14px] text-danger">{failed}</p>{/if}
			{:else}
				<noscript><p class="text-[14px] text-fg-2">Turn on JavaScript to open this link.</p></noscript>
				<div class="h-11"></div>
			{/if}
		</div>
		<p class="mt-4 text-[13px] text-fg-3">View and listen only.</p>
	</div>
</div>
