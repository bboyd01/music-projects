import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { decodeOptions, encodeOptions, fingerprint, parseShareToken, SHARE_SECTIONS, shareToken, type ShareOptions } from './share-link';

const keys = { project: 'a'.repeat(32), track: 'b'.repeat(32) };
const opts = (on: string[]): ShareOptions => Object.fromEntries(SHARE_SECTIONS.map((k) => [k, on.includes(k)])) as ShareOptions;

describe('share links', () => {
	test('every combination of sections survives the round trip', () => {
		for (let n = 1; n < 64; n++) {
			const o = opts(SHARE_SECTIONS.filter((_, i) => n & (1 << i)));
			expect(decodeOptions(encodeOptions(o))).toEqual(o);
		}
	});

	test('nothing chosen, or junk, is not a valid link', () => {
		expect(decodeOptions('00')).toBeNull();
		expect(decodeOptions('40')).toBeNull(); // no seventh section
		expect(decodeOptions('1')).toBeNull(); // single-digit (older) format
		expect(decodeOptions('zz')).toBeNull();
		expect(parseShareToken('t.abc.01.short')).toBeNull();
		expect(parseShareToken('x.abc.01.' + 'A'.repeat(22))).toBeNull();
	});

	test('fingerprint is the first 128 bits of SHA-256, base64url', () => {
		const expected = createHash('sha256').update(`${keys.project}:${keys.track}:t:abc123:v`).digest().subarray(0, 16).toString('base64url');
		expect(fingerprint(keys, 't', 'abc123', 'v')).toBe(expected);
	});

	test('status is one of the choices', () => {
		const t = parseShareToken(shareToken(keys, 'p', 'abc123', opts(['status'])))!;
		expect(t.sections).toBe('20');
		expect(t.options.status).toBe(true);
		expect(t.options.audio).toBe(false);
	});

	test('a link parses back to what was chosen', () => {
		const token = shareToken(keys, 't', 'abc123', opts(['audio', 'comments']));
		expect(parseShareToken(token)).toMatchObject({ kind: 't', id: 'abc123', options: opts(['audio', 'comments']) });
	});

	test('changing the sections in a link breaks its fingerprint', () => {
		const t = parseShareToken(shareToken({ project: keys.project }, 'p', 'abc123', opts(['audio'])))!;
		expect(fingerprint({ project: keys.project }, 'p', 'abc123', '3f')).not.toBe(t.fingerprint);
		expect(fingerprint({ project: keys.project }, 'p', 'abc123', t.sections)).toBe(t.fingerprint);
	});

	test('a new key (revoke) breaks old links', () => {
		const t = parseShareToken(shareToken(keys, 't', 'abc123', opts(['audio'])))!;
		expect(fingerprint({ ...keys, project: 'c'.repeat(32) }, 't', 'abc123', t.sections)).not.toBe(t.fingerprint);
	});
});
