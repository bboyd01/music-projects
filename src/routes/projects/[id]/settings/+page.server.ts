import { and, asc, eq, isNull } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { imageUrl } from '#lib/server/images.ts';
import type { ImageData } from '#lib/server/db/schema.ts';
import { countShareLinks } from '#lib/server/share.ts';

export async function load({ params, parent }) {
	const { role } = await parent();
	const images = db
		.select({ id: schema.inspirations.id, data: schema.inspirations.data })
		.from(schema.inspirations)
		.where(
			and(eq(schema.inspirations.projectId, params.id), isNull(schema.inspirations.trackId), eq(schema.inspirations.type, 'image'))
		)
		.orderBy(asc(schema.inspirations.createdAt))
		.all()
		.map((i) => ({ id: i.id, url: imageUrl((i.data as ImageData).file)! }));
	return { images, shareLinks: role === 'viewer' ? 0 : countShareLinks({ projectId: params.id }) };
}
