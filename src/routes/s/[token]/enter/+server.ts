import { error, json } from '@sveltejs/kit';
import { checkSolution, findShareLink, grantViewer } from '#lib/server/share.ts';

/** The welcome screen's button: a solved puzzle earns a viewer cookie for this link. */
export async function POST({ params, request, cookies, url }) {
	const link = findShareLink(params.token);
	if (!link) error(404, 'Not found');
	const body = await request.json().catch(() => ({}));
	if (!checkSolution(link, body)) error(400, 'Please reload the page and try again.');
	grantViewer(link, params.token, cookies, url.protocol === 'https:');
	return json({ ok: true });
}
