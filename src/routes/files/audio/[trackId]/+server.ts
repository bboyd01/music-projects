import { requireTrackAccess } from '#lib/server/access.ts';
import { streamTrackAudio } from '#lib/server/audio-stream.ts';

export function GET({ params, request, locals }) {
	requireTrackAccess(locals.user, params.trackId, 'viewer');
	return streamTrackAudio(params.trackId, request);
}
