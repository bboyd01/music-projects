<!-- Share: an arrow leaving a box (Lucide has no exact match), drawn at the app's line weight. -->
<script lang="ts">
	let { size = 16, class: cls = '' }: { size?: number; class?: string } = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.8"
	stroke-linecap="round"
	stroke-linejoin="round"
	class={cls}
	aria-hidden="true"
>
	<path d="M9.5 4.5H7A2.5 2.5 0 0 0 4.5 7v10A2.5 2.5 0 0 0 7 19.5h10a2.5 2.5 0 0 0 2.5-2.5v-2.5" />
	<path d="M8.5 15.5c0-4.2 2.8-7 7-7h1.5" />
	<path d="M16.5 4.5 20.5 8.5 16.5 12.5Z" fill="currentColor" />
</svg>
