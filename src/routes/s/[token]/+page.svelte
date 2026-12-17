<script lang="ts">
	import SharedTrackView from '#lib/components/share/SharedTrackView.svelte';
	import SharedProjectView from '#lib/components/share/SharedProjectView.svelte';

	let { data } = $props();
</script>

{#if data.view?.kind === 'track'}
	<SharedTrackView view={data.view} />
{:else if data.view?.kind === 'project'}
	<SharedProjectView view={data.view} />
{/if}
