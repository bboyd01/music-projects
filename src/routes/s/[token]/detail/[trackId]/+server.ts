import { error, json } from '@sveltejs/kit';
import { findShareLink, isViewer } from '#lib/server/share.ts';
import { sharedDetail } from '#lib/server/share-view.ts';

/** The app's player, on a shared page: comment markers and inspirations for the playing track. */
export function GET({ params, cookies }) {
	const link = findShareLink(params.token);
	if (!link || !isViewer(link, cookies)) error(404, 'Not found');
	const detail = sharedDetail(link, params.token, params.trackId);
	if (!detail) error(404, 'Not found');
	return json(detail);
}
