import { error } from '@sveltejs/kit';
import { findShareLink } from '#lib/server/share.ts';
import { sharedProject, sharedTrack } from '#lib/server/share-view.ts';

export async function load({ params, parent }) {
	const { gate } = await parent();
	if (gate) return { view: null };
	const link = findShareLink(params.token)!;
	if (link.trackId) {
		const view = sharedTrack(link, params.token, link.trackId);
		if (!view) error(404, 'This link isn’t available.');
		return { view, backdrop: view.backdrop };
	}
	const view = sharedProject(link, params.token);
	return { view, backdrop: view.backdrop };
}
