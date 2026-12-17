import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { meetsTarget, sha256Words, solve } from './pow';

const hex = (w: Uint32Array) => [...w].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');

describe('proof of work', () => {
	test.each(['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'a'.repeat(200), '9f3c0a:123456'])('sha256 matches node for %#', (s) => {
		expect(hex(sha256Words(s))).toBe(createHash('sha256').update(s).digest('hex'));
	});

	test('a solved nonce checks out on the server side', async () => {
		const challenge = 'a1b2c3d4e5f6a7b8c9d0e1f2';
		const nonce = await solve(challenge, 12);
		const first = createHash('sha256').update(`${challenge}:${nonce}`).digest().readUInt32BE(0);
		expect(first >>> (32 - 12)).toBe(0);
		expect(meetsTarget(first, 12)).toBe(true);
	});
});
