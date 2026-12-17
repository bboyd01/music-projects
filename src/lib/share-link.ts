import { sha256Words } from './pow';

/**
 * Share links are built in the sharer's browser, with no server round trip:
 *
 *   /s/<t|p>.<id>.<sections>.<fingerprint>
 *
 * <sections> is a bit set of the chosen sections, as two hex digits.
 *
 * The fingerprint hashes the project's secret share key (plus the track's, for
 * a track) with the id and the chosen sections. Recipients never see the keys,
 * so they can't make a link that shows more. Revoking gives the project or
 * track a new key, which breaks every earlier link; a track's links include
 * its project's key, so revoking a project revokes its tracks too.
 */

export const SHARE_SECTIONS = ['audio', 'description', 'todos', 'comments', 'inspirations', 'status'] as const;
export type ShareSection = (typeof SHARE_SECTIONS)[number];
export type ShareOptions = Record<ShareSection, boolean>;
export type ShareKind = 't' | 'p';

export function encodeOptions(o: ShareOptions): string {
	return SHARE_SECTIONS.reduce((n, k, i) => (o[k] ? n | (1 << i) : n), 0)
		.toString(16)
		.padStart(2, '0');
}

export function decodeOptions(s: string): ShareOptions | null {
	if (!/^[0-9a-f]{2}$/.test(s)) return null;
	const n = parseInt(s, 16);
	if (n >= 1 << SHARE_SECTIONS.length) return null;
	if (!n) return null; // at least one section
	return Object.fromEntries(SHARE_SECTIONS.map((k, i) => [k, !!(n & (1 << i))])) as ShareOptions;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** First 128 bits of the SHA-256, as 22 base64url characters. */
export function fingerprint(keys: { project: string; track?: string | null }, kind: ShareKind, id: string, sections: string): string {
	const w = sha256Words(`${keys.project}:${keys.track ?? ''}:${kind}:${id}:${sections}`);
	const bytes: number[] = [];
	for (let i = 0; i < 4; i++) bytes.push(w[i] >>> 24, (w[i] >>> 16) & 255, (w[i] >>> 8) & 255, w[i] & 255);
	let out = '';
	for (let i = 0; i < bytes.length; i += 3) {
		const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
		out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '') + (i + 2 < bytes.length ? B64[n & 63] : '');
	}
	return out;
}

/** The token part of a share link: everything after /s/. */
export function shareToken(keys: { project: string; track?: string | null }, kind: ShareKind, id: string, options: ShareOptions): string {
	const sections = encodeOptions(options);
	return `${kind}.${id}.${sections}.${fingerprint(keys, kind, id, sections)}`;
}

export function parseShareToken(token: string) {
	const m = /^([tp])\.([0-9a-z]{1,32})\.([0-9a-f]{2})\.([A-Za-z0-9_-]{22})$/.exec(token);
	if (!m) return null;
	const options = decodeOptions(m[3]);
	return options ? { kind: m[1] as ShareKind, id: m[2], sections: m[3], fingerprint: m[4], options } : null;
}
