import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { Cookies } from '@sveltejs/kit';
import { db, schema } from './db';
import { POW_BITS } from '#lib/pow.ts';
import { fingerprint, parseShareToken, type ShareOptions } from '#lib/share-link.ts';

/**
 * Read-only share links.
 *
 * - Links are built in the sharer's browser from the project's and track's
 *   secret share keys (see share-link.ts); nothing is stored per link. The
 *   server checks a link by recomputing its fingerprint. A new key revokes.
 * - Recipients first see a welcome screen. Its button is drawn by JavaScript
 *   and asks the browser to solve a small proof-of-work puzzle; only then does
 *   the server set a signed viewer cookie scoped to that link's path.
 * - Shared pages, audio and images are served only with that cookie, and
 *   only the sections the sharer chose.
 */

export type ShareLink = {
	/** The link's fingerprint: changes when it's revoked. */
	id: string;
	projectId: string;
	/** Null = the whole project. */
	trackId: string | null;
	options: ShareOptions;
};

const CHALLENGE_MS = 10 * 60 * 1000;
const VIEWER_MS = 24 * 60 * 60 * 1000;
const COOKIE = 'mp_share';
const SECRET_KEY = 'shareSecret';

let secret: Buffer | null = null;
/** Server-side signing key for challenges and viewer cookies, created once and kept in app settings. */
function signingKey(): Buffer {
	if (secret) return secret;
	const row = db.select().from(schema.appSettings).where(eq(schema.appSettings.key, SECRET_KEY)).get();
	let value = typeof row?.value === 'string' ? row.value : null;
	if (!value) {
		value = randomBytes(32).toString('hex');
		db.insert(schema.appSettings).values({ key: SECRET_KEY, value }).onConflictDoNothing().run();
		value = db.select().from(schema.appSettings).where(eq(schema.appSettings.key, SECRET_KEY)).get()!.value as string;
	}
	secret = Buffer.from(value, 'hex');
	return secret;
}

const sign = (data: string) => createHmac('sha256', signingKey()).update(data).digest('base64url');
function sameSig(a: string, b: string) {
	const x = Buffer.from(a);
	const y = Buffer.from(b);
	return x.length === y.length && timingSafeEqual(x, y);
}

// ── Keys ────────────────────────────────────────────────────────────────────

const newKey = () => randomBytes(16).toString('hex');

/** The share keys a sharer's page needs (created the first time). Editors only. */
export function shareKeys(projectId: string, trackId?: string) {
	const project = ensureKey(schema.projects, projectId);
	return { project, track: trackId ? ensureKey(schema.tracks, trackId) : null };
}

function ensureKey(table: typeof schema.projects | typeof schema.tracks, id: string): string {
	const row = db.select({ key: table.shareKey }).from(table).where(eq(table.id, id)).get();
	if (row?.key) return row.key;
	const key = newKey();
	db.update(table).set({ shareKey: key }).where(eq(table.id, id)).run();
	return key;
}

/** Revoke: a new key breaks every earlier link (a project's also breaks its tracks' links). */
export function revokeSharing(kind: 'project' | 'track', id: string) {
	const table = kind === 'project' ? schema.projects : schema.tracks;
	db.update(table).set({ shareKey: newKey() }).where(eq(table.id, id)).run();
}

/** Check a link against the current keys. */
export function findShareLink(token: string): ShareLink | null {
	const t = parseShareToken(token);
	if (!t) return null;
	let projectId: string;
	let trackId: string | null = null;
	let trackKey: string | null = null;
	if (t.kind === 't') {
		const track = db.select({ projectId: schema.tracks.projectId, key: schema.tracks.shareKey }).from(schema.tracks).where(eq(schema.tracks.id, t.id)).get();
		if (!track?.key) return null;
		projectId = track.projectId;
		trackId = t.id;
		trackKey = track.key;
	} else projectId = t.id;
	const projectKey = db.select({ key: schema.projects.shareKey }).from(schema.projects).where(eq(schema.projects.id, projectId)).get()?.key;
	if (!projectKey) return null;
	const expected = fingerprint({ project: projectKey, track: trackKey }, t.kind, t.id, t.sections);
	if (!sameSig(expected, t.fingerprint)) return null;
	return { id: t.fingerprint, projectId, trackId, options: t.options };
}

// ── Welcome screen challenge ────────────────────────────────────────────────

export type Challenge = { c: string; exp: number; sig: string; bits: number };

export function issueChallenge(link: ShareLink): Challenge {
	const c = randomBytes(12).toString('hex');
	const exp = Date.now() + CHALLENGE_MS;
	return { c, exp, sig: sign(`challenge.${link.id}.${c}.${exp}`), bits: POW_BITS };
}

export function checkSolution(link: ShareLink, body: Record<string, unknown>): boolean {
	const { c, exp, sig, nonce } = body;
	if (typeof c !== 'string' || typeof sig !== 'string' || typeof exp !== 'number' || typeof nonce !== 'number') return false;
	if (!/^[0-9a-f]{24}$/.test(c) || !Number.isSafeInteger(nonce) || nonce < 0) return false;
	if (exp < Date.now() || !sameSig(sig, sign(`challenge.${link.id}.${c}.${exp}`))) return false;
	const digest = createHash('sha256').update(`${c}:${nonce}`).digest();
	return digest.readUInt32BE(0) >>> (32 - POW_BITS) === 0;
}

// ── Viewer cookie ───────────────────────────────────────────────────────────

const cookiePath = (token: string) => `/s/${token}`;

export function grantViewer(link: ShareLink, token: string, cookies: Cookies, secure: boolean) {
	const exp = Date.now() + VIEWER_MS;
	cookies.set(COOKIE, `${link.id}.${exp}.${sign(`viewer.${link.id}.${exp}`)}`, {
		path: cookiePath(token),
		httpOnly: true,
		sameSite: 'lax',
		secure,
		expires: new Date(exp)
	});
}

export function isViewer(link: ShareLink, cookies: Cookies): boolean {
	const v = cookies.get(COOKIE);
	if (!v) return false;
	const [id, expStr, sig] = v.split('.');
	const exp = Number(expStr);
	return id === link.id && exp > Date.now() && !!sig && sameSig(sig, sign(`viewer.${link.id}.${exp}`));
}

// ── What a link may show ────────────────────────────────────────────────────

/** Image files a link may serve: the uploaded cover, plus inspiration images when inspirations are shared. */
export function imageAllowed(link: ShareLink, name: string, extra: string[] = []): boolean {
	const p = db.select().from(schema.projects).where(eq(schema.projects.id, link.projectId)).get();
	if (!p) return false;
	if (name === p.coverFull || name === p.coverBackdrop || extra.includes(name)) return true;
	if (!link.options.inspirations) return false;
	const row = db
		.select({ id: schema.inspirations.id })
		.from(schema.inspirations)
		.where(
			and(
				eq(schema.inspirations.projectId, link.projectId),
				link.trackId ? eq(schema.inspirations.trackId, link.trackId) : undefined,
				sql`(json_extract(${schema.inspirations.data}, '$.file') = ${name} OR json_extract(${schema.inspirations.data}, '$.thumb') = ${name})`
			)
		)
		.get();
	return !!row;
}
