import fs from 'node:fs';
import { Readable } from 'node:stream';
import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db, schema } from './db';
import { audioPath } from './audio';

/** Streams a track's audio with HTTP Range support (needed for seeking, especially on iOS Safari). */
export function streamTrackAudio(trackId: string, request: Request, { download = true }: { download?: boolean } = {}) {
	const audio = db.select().from(schema.audioFiles).where(eq(schema.audioFiles.trackId, trackId)).get();
	if (!audio) error(404, 'No audio for this track');
	const file = audioPath(audio.path);
	let size: number;
	try {
		size = fs.statSync(file).size;
	} catch {
		error(404, 'Audio file missing');
	}

	const headers: Record<string, string> = {
		'content-type': audio.mime,
		'accept-ranges': 'bytes',
		'cache-control': 'private, max-age=86400'
	};
	if (download) headers['content-disposition'] = `inline; filename*=UTF-8''${encodeURIComponent(audio.filename)}`;

	const range = request.headers.get('range');
	const m = range?.match(/^bytes=(\d*)-(\d*)$/);
	if (m && (m[1] || m[2])) {
		let start = m[1] ? Number(m[1]) : size - Number(m[2]);
		let end = m[1] && m[2] ? Number(m[2]) : size - 1;
		start = Math.max(0, start);
		end = Math.min(end, size - 1);
		if (start > end || start >= size) {
			return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
		}
		const stream = Readable.toWeb(fs.createReadStream(file, { start, end })) as ReadableStream;
		return new Response(stream, {
			status: 206,
			headers: { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(end - start + 1) }
		});
	}
	const stream = Readable.toWeb(fs.createReadStream(file)) as ReadableStream;
	return new Response(stream, { headers: { ...headers, 'content-length': String(size) } });
}
