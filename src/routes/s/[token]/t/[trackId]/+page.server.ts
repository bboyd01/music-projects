import { error, redirect } from '@sveltejs/kit';
import { findShareLink } from '#lib/server/share.ts';
import { sharedTrack } from '#lib/server/share-view.ts';

/** A track inside a shared project. */
export async function load({ params, parent }) {
	const { gate } = await parent();
	if (gate) redirect(303, `/s/${params.token}`);
	const link = findShareLink(params.token)!;
	if (link.trackId) redirect(303, `/s/${params.token}`);
	const view = sharedTrack(link, params.token, params.trackId);
	if (!view) error(404, 'Track not found');
	return { view, backdrop: view.backdrop };
}
