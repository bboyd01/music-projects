import { redirect } from '@sveltejs/kit';

// The Listen page was replaced by the fullscreen player, which opens over any page.
export function load() {
	redirect(308, '/projects');
}
