import { error, json } from '@sveltejs/kit';
import { requireProjectAccess, requireTrackAccess } from '#lib/server/access.ts';
import { readJson, str } from '#lib/server/http.ts';
import { config } from '#lib/server/config.ts';
import { countShareLinks, createShareLink, normalizeOptions, revokeShareLinks, SHARE_OPTION_KEYS } from '#lib/server/share.ts';

/** The track or project a request is about; sharing needs editor access. */
function target(locals: App.Locals, q: { trackId?: unknown; projectId?: unknown }) {
	if (q.trackId) {
		const { track, user } = requireTrackAccess(locals.user, str(q.trackId, 'Track'), 'editor');
		return { projectId: track.projectId, trackId: track.id, user };
	}
	if (q.projectId) {
		const projectId = str(q.projectId, 'Project');
		const { user } = requireProjectAccess(locals.user, projectId, 'editor');
		return { projectId, trackId: null, user };
	}
	error(400, 'Choose a track or project');
}

const fromQuery = (url: URL) => ({ trackId: url.searchParams.get('trackId') ?? undefined, projectId: url.searchParams.get('projectId') ?? undefined });

/** Create a link. Body: { trackId } or { projectId }, plus options. */
export async function POST({ request, locals, url }) {
	const body = await readJson(request);
	const t = target(locals, body);
	const options = normalizeOptions(body.options);
	if (!SHARE_OPTION_KEYS.some((k) => options[k])) error(400, 'Choose at least one thing to share');
	const token = createShareLink({ ...t, options, userId: t.user.id });
	return json({ url: `${config.publicUrl || url.origin}/s/${token}` }, { status: 201 });
}

/** How many links are active. */
export function GET({ url, locals }) {
	const t = target(locals, fromQuery(url));
	return json({ count: countShareLinks(t.trackId ? { trackId: t.trackId } : { projectId: t.projectId }) });
}

/** Revoke every link for a track, or for a project and all its tracks. */
export function DELETE({ url, locals }) {
	const t = target(locals, fromQuery(url));
	return json({ revoked: revokeShareLinks(t.trackId ? { trackId: t.trackId } : { projectId: t.projectId }) });
}
