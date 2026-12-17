import { and, eq } from 'drizzle-orm';
import { db, schema } from './db';
import { fallbackForProject } from './backgrounds';
import { listConnections, listInspirations, listTracks, projectBackdrop, trackChecklists, trackComments, type InspirationView } from './queries';
import type { ShareLink } from './db/schema';

/**
 * What a share link shows. Every section is left out entirely (not just hidden)
 * unless the sharer chose it, and image URLs go through the link's own route.
 */

const IMG_PREFIX = '/files/images/';
const imageName = (url: string | null | undefined) => (url?.startsWith(IMG_PREFIX) ? url.slice(IMG_PREFIX.length) : null);

function rewrite(base: string, url: string | null | undefined) {
	const name = imageName(url);
	return name ? `${base}/img/${name}` : (url ?? null);
}

function shareInspiration(base: string, i: InspirationView): InspirationView {
	if (i.type === 'image') return { ...i, data: { ...i.data, url: rewrite(base, i.data.url)! } };
	if (i.type === 'audio') return { ...i, data: { ...i.data, thumbUrl: rewrite(base, i.data.thumbUrl) } };
	return i;
}

/** Background behind shared pages: the uploaded cover, or a canvas image only if inspirations are shared. */
export function shareBackdrop(link: ShareLink, base: string) {
	const project = db.select().from(schema.projects).where(eq(schema.projects.id, link.projectId)).get()!;
	const b = projectBackdrop(project);
	// A canvas image only when inspirations are shared; otherwise the app's background.
	const pick = b.source === 'inspiration' && !link.options.inspirations ? fallbackForProject(project.id) : b;
	return {
		backdrop: rewrite(base, pick.backdrop)!,
		full: rewrite(base, pick.full)!,
		images: [imageName(pick.backdrop), imageName(pick.full)].filter((n): n is string => !!n)
	};
}

function audioFor(base: string, trackId: string) {
	const a = db.select().from(schema.audioFiles).where(eq(schema.audioFiles.trackId, trackId)).get();
	return a ? { url: `${base}/audio/${trackId}?v=${a.id}`, duration: a.duration, peaks: a.peaks ?? null } : null;
}

export function sharedTrack(link: ShareLink, token: string, trackId: string) {
	const base = `/s/${token}`;
	const track = db
		.select()
		.from(schema.tracks)
		.where(and(eq(schema.tracks.id, trackId), eq(schema.tracks.projectId, link.projectId)))
		.get();
	if (!track || (link.trackId && link.trackId !== track.id)) return null;
	const project = db.select({ name: schema.projects.name }).from(schema.projects).where(eq(schema.projects.id, link.projectId)).get()!;
	const o = link.options;
	return {
		kind: 'track' as const,
		base,
		options: o,
		projectName: project.name,
		/** Project links can go back to the track list. */
		backHref: link.trackId ? null : base,
		track: { id: track.id, title: track.title, icon: track.icon },
		audio: o.audio ? audioFor(base, track.id) : null,
		description: o.description ? track.description : null,
		checklists: o.todos
			? trackChecklists(track.id).map((l) => ({ id: l.id, title: l.title, todos: l.todos.map((t) => ({ id: t.id, text: t.text, done: t.done, timestampSec: t.timestampSec })) }))
			: null,
		comments: o.comments
			? trackComments(track.id).map((c) => ({
					id: c.id,
					body: c.body,
					timestampSec: c.timestampSec,
					createdAt: c.createdAt,
					author: { name: c.author.name, username: c.author.username },
					resolved: !!c.resolvedAt
				}))
			: null,
		inspirations: o.inspirations ? listInspirations(link.projectId, track.id).map((i) => shareInspiration(base, i)) : null,
		backdrop: shareBackdrop(link, base)
	};
}

export function sharedProject(link: ShareLink, token: string) {
	const base = `/s/${token}`;
	const project = db.select().from(schema.projects).where(eq(schema.projects.id, link.projectId)).get()!;
	const o = link.options;
	return {
		kind: 'project' as const,
		base,
		options: o,
		project: { name: project.name, description: o.description ? project.description : null },
		tracks: listTracks(project.id).map((t) => ({
			id: t.id,
			title: t.title,
			icon: t.icon,
			duration: o.audio ? (t.audio?.duration ?? null) : null,
			hasAudio: o.audio && !!t.audio,
			commentCount: o.comments ? t.commentCount : null,
			todoDone: o.todos ? t.todoDone : null,
			todoTotal: o.todos ? t.todoTotal : null
		})),
		inspirations: o.inspirations ? listInspirations(project.id).map((i) => shareInspiration(base, i)) : null,
		connections: o.inspirations ? listConnections(project.id) : null,
		backdrop: shareBackdrop(link, base)
	};
}

export type SharedTrack = NonNullable<ReturnType<typeof sharedTrack>>;
export type SharedProject = ReturnType<typeof sharedProject>;
