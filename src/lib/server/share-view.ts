import { and, eq } from 'drizzle-orm';
import { db, schema } from './db';
import { fallbackForProject } from './backgrounds';
import {
	listConnections,
	listInspirations,
	listTracks,
	projectBackdrop,
	projectQueue,
	trackChecklists,
	trackComments,
	type CommentView,
	type InspirationView,
	type TrackRow
} from './queries';
import type { TrackFieldId } from '#lib/track-fields.ts';
import type { ShareLink } from './share';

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

/** Comments as the app shows them, minus anything that identifies accounts. */
function sharedComments(trackId: string): CommentView[] {
	return trackComments(trackId).map((c) => ({ ...c, author: { id: '', name: c.author.name, username: c.author.username }, hasTodo: false }));
}

const blankDates = { startDate: null, dueDate: null } as const;

/** Data for a shared track page, in the same shapes the app's track page components use. */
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
	const a = o.audio ? db.select().from(schema.audioFiles).where(eq(schema.audioFiles.trackId, track.id)).get() : undefined;
	return {
		kind: 'track' as const,
		base,
		options: o,
		projectId: link.projectId,
		projectName: project.name,
		/** Project links can go back to the track list. */
		backHref: link.trackId ? null : base,
		track: { id: track.id, title: track.title, icon: track.icon, statusId: o.status ? track.statusId : null },
		audio: a ? { filename: a.filename, duration: a.duration, size: a.size, uploadedAt: a.uploadedAt } : null,
		description: o.description ? track.description : null,
		checklists: o.todos ? trackChecklists(track.id) : null,
		comments: o.comments ? sharedComments(track.id) : null,
		inspirations: o.inspirations ? listInspirations(link.projectId, track.id).map((i) => shareInspiration(base, i)) : null,
		backdrop: shareBackdrop(link, base)
	};
}

/** Data for a shared project page: the track list as the app shows it, with only the shared columns. */
export function sharedProject(link: ShareLink, token: string) {
	const base = `/s/${token}`;
	const project = db.select().from(schema.projects).where(eq(schema.projects.id, link.projectId)).get()!;
	const o = link.options;
	const fields: TrackFieldId[] = [];
	if (o.status) fields.push('status');
	if (o.audio) fields.push('audio');
	if (o.comments) fields.push('comments');
	if (o.todos) fields.push('todos');
	if (o.inspirations) fields.push('inspirations');
	if (o.description) fields.push('description');
	return {
		kind: 'project' as const,
		base,
		options: o,
		fields,
		project: { id: project.id, name: project.name, description: o.description ? project.description : null },
		tracks: listTracks(project.id).map(
			(t): TrackRow => ({
				...t,
				...blankDates,
				statusId: o.status ? t.statusId : null,
				audio: o.audio ? t.audio : null,
				description: o.description ? t.description : '',
				commentCount: o.comments ? t.commentCount : 0,
				todoDone: o.todos ? t.todoDone : 0,
				todoTotal: o.todos ? t.todoTotal : 0,
				inspirationCount: o.inspirations ? t.inspirationCount : 0
			})
		),
		inspirations: o.inspirations ? listInspirations(project.id).map((i) => shareInspiration(base, i)) : null,
		connections: o.inspirations ? listConnections(project.id) : null,
		backdrop: shareBackdrop(link, base)
	};
}

/** The player's queue through a share link: tracks with audio (just the one for a track link). */
export function sharedQueue(link: ShareLink, token: string) {
	const base = `/s/${token}`;
	const project = db.select().from(schema.projects).where(eq(schema.projects.id, link.projectId)).get()!;
	const b = shareBackdrop(link, base);
	const tracks = link.options.audio
		? projectQueue(project.id)
				.filter((t) => !link.trackId || t.id === link.trackId)
				.map((t) => ({ ...t, url: `${base}/audio/${t.id}?v=${t.audioId}` }))
		: [];
	return { project: { id: project.id, name: project.name, backdrop: { backdrop: b.backdrop, full: b.full, source: 'cover' as const } }, tracks };
}

/** What the player shows for the current track (comment markers, the inspiration collage). */
export function sharedDetail(link: ShareLink, token: string, trackId: string) {
	const view = sharedTrack(link, token, trackId);
	if (!view) return null;
	// Only what the player uses; nothing that wasn't chosen.
	return {
		track: { id: view.track.id, projectId: link.projectId, title: view.track.title, icon: view.track.icon },
		role: 'viewer' as const,
		audio: null,
		comments: view.comments ?? [],
		checklists: view.checklists ?? [],
		inspirations: view.inspirations ?? [],
		members: []
	};
}

export type SharedTrack = NonNullable<ReturnType<typeof sharedTrack>>;
export type SharedProject = ReturnType<typeof sharedProject>;
