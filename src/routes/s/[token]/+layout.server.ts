import { error } from '@sveltejs/kit';
import { findShareLink, isViewer, issueChallenge } from '#lib/server/share.ts';
import { listStatuses } from '#lib/server/queries.ts';

export function load({ params, cookies, setHeaders }) {
	setHeaders({ 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'cache-control': 'private, no-store' });
	const link = findShareLink(params.token);
	if (!link) error(404, 'This link isn’t available. It may have been turned off.');
	// Until the welcome screen is passed, nothing about the content is sent.
	if (!isViewer(link, cookies)) return { gate: issueChallenge(link), kind: link.trackId ? ('track' as const) : ('project' as const) };
	return {
		gate: null,
		kind: link.trackId ? ('track' as const) : ('project' as const),
		/** Where the app's player reads this link's queue and track pages. */
		share: { base: `/s/${params.token}`, projectLink: !link.trackId },
		/** Status names and colors, when status is shared. */
		statuses: link.options.status ? listStatuses() : []
	};
}
