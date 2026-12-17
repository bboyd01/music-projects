<script lang="ts">
	let { data } = $props();
</script>

<svelte:head><title>Demo · Music Projects</title></svelte:head>

<div class="flex min-h-dvh items-center justify-center p-6">
	<div class="enter w-full max-w-sm">
		<p class="eyebrow mb-3 text-center">Music Projects</p>
		<h1 class="serif mb-8 text-center text-4xl">Open the demo?</h1>
		<form method="POST" class="glass-blur space-y-4 rounded-2xl p-5">
			<p class="text-[14px] text-fg-2">
				You’re signed in as <strong class="text-fg">{data.signedInAs}</strong>. Opening the demo signs you out of your account in this browser.
			</p>
			<button class="btn btn-primary h-10 w-full">Sign out and open the demo</button>
			<a href="/projects" class="btn btn-ghost h-10 w-full">Stay signed in</a>
		</form>
	</div>
</div>
