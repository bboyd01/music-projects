import fs from 'node:fs/promises';
import path from 'node:path';
import { error } from '@sveltejs/kit';
import { config } from '#lib/server/config.ts';
import { isSafeImageName } from '#lib/server/images.ts';
import { findShareLink, imageAllowed, isViewer } from '#lib/server/share.ts';
import { shareBackdrop } from '#lib/server/share-view.ts';

/** Images on a shared page: the backdrop, and inspiration images when those are shared. */
export async function GET({ params, cookies }) {
	const link = findShareLink(params.token);
	if (!link || !isViewer(link, cookies) || !isSafeImageName(params.name)) error(404, 'Not found');
	if (!imageAllowed(link, params.name, shareBackdrop(link, `/s/${params.token}`).images)) error(404, 'Not found');
	try {
		const data = await fs.readFile(path.join(config.imageDir, params.name));
		return new Response(new Uint8Array(data), { headers: { 'content-type': 'image/webp', 'cache-control': 'private, max-age=3600' } });
	} catch {
		error(404, 'Not found');
	}
}
