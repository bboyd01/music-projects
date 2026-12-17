<script lang="ts">
	import SharedTrackView from '#lib/components/share/SharedTrackView.svelte';

	let { data } = $props();
</script>

{#key data.view.track.id}
	<SharedTrackView view={data.view} />
{/key}
