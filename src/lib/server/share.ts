import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { Cookies } from '@sveltejs/kit';
import { db, schema } from './db';
import { newId, newToken } from './id';
import type { ShareLink, ShareOptions } from './db/schema';
import { POW_BITS } from '#lib/pow.ts';

/**
 * Read-only share links.
 *
 * - A link is /s/<token>. Only sha256(token) is stored, so links can't be
 *   rebuilt from the database, and deleting rows revokes them.
 * - Recipients first see a welcome screen. Its button is drawn by JavaScript
 *   and asks the browser to solve a small proof-of-work puzzle; only then does
 *   the server set a signed viewer cookie scoped to that link's path.
 * - Shared pages, audio and images are served only with that cookie, and
 *   only the sections the sharer chose.
 */

export const SHARE_OPTION_KEYS = ['audio', 'description', 'todos', 'comments', 'inspirations'] as const;
const CHALLENGE_MS = 10 * 60 * 1000;
const VIEWER_MS = 24 * 60 * 60 * 1000;
const COOKIE = 'mp_share';
const SECRET_KEY = 'shareSecret';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

let secret: Buffer | null = null;
/** Server-side signing key, created once and kept in app settings. */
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

export function normalizeOptions(raw: unknown): ShareOptions {
	const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	return Object.fromEntries(SHARE_OPTION_KEYS.map((k) => [k, o[k] !== false])) as ShareOptions;
}

export function createShareLink(opts: { projectId: string; trackId: string | null; options: ShareOptions; userId: string }) {
	const token = newToken();
	db.insert(schema.shareLinks)
		.values({ id: newId(), tokenHash: sha256(token), projectId: opts.projectId, trackId: opts.trackId, options: opts.options, createdBy: opts.userId })
		.run();
	return token;
}

/** Revoke links: a track's own links, or every link in a project (its tracks' links too). */
export function revokeShareLinks(where: { projectId: string } | { trackId: string }) {
	const cond = 'trackId' in where ? eq(schema.shareLinks.trackId, where.trackId) : eq(schema.shareLinks.projectId, where.projectId);
	return db.delete(schema.shareLinks).where(cond).run().changes;
}

export function countShareLinks(where: { projectId: string } | { trackId: string }) {
	const cond = 'trackId' in where ? eq(schema.shareLinks.trackId, where.trackId) : eq(schema.shareLinks.projectId, where.projectId);
	return db.select({ n: sql<number>`count(*)` }).from(schema.shareLinks).where(cond).get()?.n ?? 0;
}

export function findShareLink(token: string): ShareLink | null {
	if (!token || token.length > 100) return null;
	return db.select().from(schema.shareLinks).where(eq(schema.shareLinks.tokenHash, sha256(token))).get() ?? null;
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
