import { goto, invalidateAll, pushState } from '$app/navigation';
import { page } from '$app/state';
import { api } from '#lib/api.ts';
import type { Backdrop, TrackDetail } from '#lib/server/queries.ts';

export type QueueTrack = {
	id: string;
	title: string;
	icon: string | null;
	filename: string;
	duration: number | null;
	url: string;
	/** Waveform peaks (0–255), or null when unavailable. */
	peaks: number[] | null;
};

type QueueResponse = {
	project: { id: string; name: string; backdrop: Backdrop };
	tracks: QueueTrack[];
};

/**
 * Global player. A single <audio> element (AudioEngine.svelte in the root layout)
 * is bound here, so playback survives client-side navigation.
 */
class Player {
	audio: HTMLAudioElement | null = null;

	project = $state<QueueResponse['project'] | null>(null);
	queue = $state<QueueTrack[]>([]);
	index = $state(-1);
	playing = $state(false);
	time = $state(0);
	duration = $state(0);
	mode = $state<'mini' | 'full'>('mini');
	detail = $state<TrackDetail | null>(null);
	loading = $state(false);

	/**
	 * On a share link the player reads from the link (/s/<token>/queue, /detail)
	 * instead of the app's API; null in the app.
	 */
	share = $state<{ base: string; projectLink: boolean } | null>(null);

	current = $derived(this.index >= 0 ? (this.queue[this.index] ?? null) : null);
	hasPrev = $derived(this.index > 0);
	hasNext = $derived(this.index >= 0 && this.index < this.queue.length - 1);

	/**
	 * Open the fullscreen player over the current page. It adds a history entry
	 * (same URL), so Back or the swipe-back gesture closes it again.
	 */
	expand() {
		if (!this.current || this.mode === 'full') return;
		if (!page.state.fullPlayer) pushState('', { fullPlayer: true });
		this.mode = 'full';
	}

	/** Close the fullscreen player, back to whatever page was underneath. */
	minimize() {
		if (this.mode !== 'full') return;
		this.mode = 'mini';
		if (page.state.fullPlayer) history.back();
	}

	/** Leave fullscreen for a page; the player's history entry is replaced, so Back skips it. */
	openPage(href: string) {
		const replaceState = !!page.state.fullPlayer;
		this.mode = 'mini';
		return goto(href, { replaceState });
	}

	/**
	 * Re-run the page's data loading without closing the fullscreen player.
	 * A plain invalidateAll() drops the shallow-routing state that marks the
	 * player's history entry, which reads as "Back was pressed" and closes it.
	 */
	refreshData() {
		if (!page.state.fullPlayer) return invalidateAll();
		return goto(location.href, { replace: true, refreshAll: true, state: page.state, reset: false });
	}

	/** Keep the player in step when Back/Forward moves across its history entry. */
	syncWithHistory() {
		const want = !!page.state.fullPlayer && !!this.current;
		if (this.mode === 'full' && !page.state.fullPlayer) this.mode = 'mini';
		else if (want && this.mode !== 'full') this.mode = 'full';
	}

	/** Switch between the app and a share link; whatever was playing from the other one stops. */
	setShare(share: { base: string; projectLink: boolean } | null) {
		if (this.share?.base === share?.base) return;
		if (this.current) this.stop();
		this.share = share;
	}

	#queueUrl(projectId: string) {
		return this.share ? `${this.share.base}/queue` : `/api/projects/${projectId}/queue`;
	}

	/** The page for a track: the app's track page, or the shared one. */
	trackHref(trackId: string | undefined) {
		if (this.share) return this.share.projectLink ? `${this.share.base}/t/${trackId}` : this.share.base;
		return `/projects/${this.project?.id}/tracks/${trackId}`;
	}

	/** Load a project's queue and start (or cue) a track. */
	async open(projectId: string, trackId: string, { autoplay = true }: { autoplay?: boolean } = {}) {
		this.loading = true;
		try {
			const data = await api<QueueResponse>('GET', this.#queueUrl(projectId));
			this.project = data.project;
			this.queue = data.tracks;
			const idx = data.tracks.findIndex((t) => t.id === trackId);
			if (idx === -1) return false;
			this.#select(idx, autoplay);
			return true;
		} finally {
			this.loading = false;
		}
	}

	/** Re-fetch the queue (e.g. after a new upload) keeping the current track. */
	async refreshQueue() {
		if (!this.project) return;
		const currentId = this.current?.id;
		const currentUrl = this.current?.url;
		const data = await api<QueueResponse>('GET', this.#queueUrl(this.project.id), undefined, { quiet: true });
		this.project = data.project;
		this.queue = data.tracks;
		const idx = data.tracks.findIndex((t) => t.id === currentId);
		if (idx === -1) {
			this.stop();
			return;
		}
		this.index = idx;
		if (data.tracks[idx].url !== currentUrl) this.#select(idx, this.playing);
	}

	#select(idx: number, autoplay: boolean) {
		const t = this.queue[idx];
		if (!t) return;
		const changed = this.current?.url !== t.url;
		this.index = idx;
		if (changed && this.audio) {
			this.audio.src = t.url;
			this.time = 0;
			this.duration = t.duration ?? 0;
			this.audio.load();
		}
		if (autoplay) this.play();
		void this.refreshDetail();
		this.#updateMediaSession();
	}

	async refreshDetail() {
		const t = this.current;
		if (!t) {
			this.detail = null;
			return;
		}
		try {
			const url = this.share ? `${this.share.base}/detail/${t.id}` : `/api/tracks/${t.id}/detail`;
			const d = await api<TrackDetail>('GET', url, undefined, { quiet: true });
			if (this.current?.id === t.id) this.detail = d;
		} catch {
			/* keep previous detail */
		}
	}

	play() {
		this.audio?.play().catch(() => (this.playing = false));
	}
	pause() {
		this.audio?.pause();
	}
	toggle() {
		if (!this.audio) return;
		if (this.audio.paused) this.play();
		else this.pause();
	}
	seek(sec: number) {
		if (!this.audio) return;
		const d = this.duration || this.audio.duration || 0;
		this.audio.currentTime = Math.max(0, d ? Math.min(sec, d - 0.05) : sec);
		this.time = this.audio.currentTime;
	}
	/** Seek within a track, loading it first if needed (used by timestamp chips). */
	async seekTrack(projectId: string, trackId: string, sec: number) {
		if (this.current?.id !== trackId) {
			const ok = await this.open(projectId, trackId, { autoplay: true });
			if (!ok) return;
			const a = this.audio;
			if (a && a.readyState < 1) {
				await new Promise<void>((r) => a.addEventListener('loadedmetadata', () => r(), { once: true }));
			}
		}
		this.seek(sec);
		this.play();
	}
	next() {
		if (this.hasNext) this.#select(this.index + 1, true);
	}
	prev() {
		// Like most players: restart the track if we're more than 3s in.
		if (this.time > 3 || !this.hasPrev) this.seek(0);
		else this.#select(this.index - 1, true);
	}
	stop() {
		this.pause();
		if (this.audio) {
			this.audio.removeAttribute('src');
			this.audio.load();
		}
		this.queue = [];
		this.index = -1;
		this.detail = null;
		this.project = null;
		this.mode = 'mini';
	}

	#updateMediaSession() {
		if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
		const t = this.current;
		if (!t) return;
		navigator.mediaSession.metadata = new MediaMetadata({
			title: t.title,
			artist: this.project?.name ?? '',
			album: t.filename,
			artwork: this.project ? [{ src: this.project.backdrop.full, sizes: '512x512' }] : []
		});
		navigator.mediaSession.setActionHandler('play', () => this.play());
		navigator.mediaSession.setActionHandler('pause', () => this.pause());
		navigator.mediaSession.setActionHandler('previoustrack', () => this.prev());
		navigator.mediaSession.setActionHandler('nexttrack', () => this.next());
		navigator.mediaSession.setActionHandler('seekto', (d) => d.seekTime != null && this.seek(d.seekTime));
	}
}

export const player = new Player();
