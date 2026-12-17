<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Pause from '@lucide/svelte/icons/pause';
	import Waveform from '../player/Waveform.svelte';
	import { formatTime } from '#lib/time.ts';

	/** A self-contained player for shared pages (the app's player needs an account). */
	let { src, peaks, duration: initialDuration }: { src: string; peaks: number[] | null; duration: number | null } = $props();

	let audio: HTMLAudioElement;
	let playing = $state(false);
	let time = $state(0);
	let duration = $state(0);
	let hover = $state<number | null>(null);
	const total = $derived(duration || initialDuration || 0);
	const progress = $derived(total ? Math.min(1, time / total) : 0);

	export function seek(sec: number, play = true) {
		audio.currentTime = Math.max(0, Math.min(sec, total || sec));
		time = audio.currentTime;
		if (play) void audio.play();
	}

	function fraction(e: PointerEvent) {
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
	}
	let dragging = false;
	function down(e: PointerEvent) {
		dragging = true;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		seek(fraction(e) * total, false);
	}
	function move(e: PointerEvent) {
		hover = fraction(e);
		if (dragging) seek(fraction(e) * total, false);
	}
	function key(e: KeyboardEvent) {
		if (e.key === 'ArrowRight') seek(time + 5, false);
		else if (e.key === 'ArrowLeft') seek(time - 5, false);
		else return;
		e.preventDefault();
	}
</script>

<audio
	bind:this={audio}
	{src}
	preload="metadata"
	onplay={() => (playing = true)}
	onpause={() => (playing = false)}
	onended={() => (playing = false)}
	ontimeupdate={() => (time = audio.currentTime)}
	ondurationchange={() => Number.isFinite(audio.duration) && (duration = audio.duration)}
></audio>

<div class="card flex items-center gap-4 p-4">
	<button
		type="button"
		class="flex size-11 shrink-0 items-center justify-center rounded-full bg-fg text-bg"
		aria-label={playing ? 'Pause' : 'Play'}
		onclick={() => (playing ? audio.pause() : audio.play())}
	>
		{#if playing}<Pause size={18} fill="currentColor" />{:else}<Play size={18} fill="currentColor" class="ml-0.5" />{/if}
	</button>
	<div class="min-w-0 flex-1">
		<div
			class="relative cursor-pointer touch-none"
			role="slider"
			tabindex="0"
			aria-label="Seek"
			aria-valuemin={0}
			aria-valuemax={Math.round(total)}
			aria-valuenow={Math.round(time)}
			aria-valuetext={formatTime(time)}
			onpointerdown={down}
			onpointermove={move}
			onpointerup={() => (dragging = false)}
			onpointerleave={() => (hover = null)}
			onkeydown={key}
		>
			{#if peaks?.length}
				<Waveform {peaks} {progress} {hover} height={44} />
			{:else}
				<div class="flex h-11 items-center">
					<div class="h-1 w-full rounded-full bg-hover">
						<div class="h-1 rounded-full bg-accent" style:width="{progress * 100}%"></div>
					</div>
				</div>
			{/if}
		</div>
		<div class="tabular mt-1 flex justify-between text-[12.5px] text-fg-3">
			<span>{formatTime(time)}</span>
			<span>{formatTime(total)}</span>
		</div>
	</div>
</div>
