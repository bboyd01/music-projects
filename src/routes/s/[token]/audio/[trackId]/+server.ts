import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { findShareLink, isViewer } from '#lib/server/share.ts';
import { streamTrackAudio } from '#lib/server/audio-stream.ts';

export function GET({ params, request, cookies }) {
	const link = findShareLink(params.token);
	if (!link || !isViewer(link, cookies) || !link.options.audio) error(404, 'Not found');
	if (link.trackId && link.trackId !== params.trackId) error(404, 'Not found');
	const track = db
		.select({ id: schema.tracks.id })
		.from(schema.tracks)
		.where(and(eq(schema.tracks.id, params.trackId), eq(schema.tracks.projectId, link.projectId)))
		.get();
	if (!track) error(404, 'Not found');
	// No file name in the response: listening only.
	return streamTrackAudio(track.id, request, { download: false });
}
