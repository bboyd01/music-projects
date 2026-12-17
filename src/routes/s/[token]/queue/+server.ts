import { error, json } from '@sveltejs/kit';
import { findShareLink, isViewer } from '#lib/server/share.ts';
import { sharedQueue } from '#lib/server/share-view.ts';

/** The app's player, on a shared page: what it can play. */
export function GET({ params, cookies }) {
	const link = findShareLink(params.token);
	if (!link || !isViewer(link, cookies)) error(404, 'Not found');
	return json(sharedQueue(link, params.token));
}
