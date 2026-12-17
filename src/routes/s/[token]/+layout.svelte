<script lang="ts">
	import { page } from '$app/state';
	import ShareWelcome from '#lib/components/share/ShareWelcome.svelte';

	let { data, children } = $props();
</script>

{#if data.gate}
	<ShareWelcome gate={data.gate} kind={data.kind} token={page.params.token!} />
{:else}
	{@render children()}
{/if}
