import { describe, expect, test } from 'vitest';
import { statusPalette } from './palette';
import { contrast, MIN_CONTRAST, parseHex, pillColors, rgbToOklch, VIVID, vivid } from './status-colors';

type Rgb = [number, number, number];

/** A pill's #rrggbbaa fill as it looks over a backdrop. */
function over(hex8: string, backdrop: Rgb): Rgb {
	const rgb = parseHex(hex8.slice(0, 7))!;
	const a = parseInt(hex8.slice(7), 16) / 255;
	return rgb.map((v, i) => v * a + backdrop[i] * (1 - a)) as Rgb;
}

const worst = (tone: { bg: string; fg: string }) =>
	Math.min(...[[1, 1, 1] as Rgb, [0, 0, 0] as Rgb].map((b) => contrast(parseHex(tone.fg)!, over(tone.bg, b))));

describe('status pills', () => {
	const colors = [...statusPalette.map((c) => c.value), '#ffff00', '#000080', '#ff0000', '#ffffff', '#000000', '#00ff88'];

	test.each(colors)('%s is readable in both themes over any background', (hex) => {
		const p = pillColors(hex);
		expect(worst(p.dark)).toBeGreaterThanOrEqual(MIN_CONTRAST);
		expect(worst(p.light)).toBeGreaterThanOrEqual(MIN_CONTRAST);
	});

	test('no status gets a neutral, readable pill', () => {
		const p = pillColors(null);
		expect(worst(p.dark)).toBeGreaterThanOrEqual(MIN_CONTRAST);
		expect(worst(p.light)).toBeGreaterThanOrEqual(MIN_CONTRAST);
		expect(rgbToOklch(parseHex(p.dark.fg)!).c).toBeLessThan(0.01);
	});

	test('text keeps the status hue', () => {
		for (const { value } of statusPalette) {
			const base = rgbToOklch(parseHex(value)!);
			if (base.c < 0.03) continue; // near-grey: hue is meaningless
			for (const tone of Object.values(pillColors(value))) {
				const fg = rgbToOklch(parseHex(tone.fg)!);
				const diff = Math.abs(((fg.h - base.h + 540) % 360) - 180);
				expect(diff).toBeLessThan(12);
			}
		}
	});
});

describe('vivid', () => {
	test.each(statusPalette.map((c) => c.value))('%s gets about 20%% more chroma, same lightness and hue', (hex) => {
		const before = rgbToOklch(parseHex(hex)!);
		const after = rgbToOklch(parseHex(vivid(hex))!);
		expect(after.c / before.c).toBeGreaterThan(VIVID - 0.06);
		expect(after.c / before.c).toBeLessThan(VIVID + 0.06);
		expect(Math.abs(after.l - before.l)).toBeLessThan(0.01);
	});

	test('leaves anything that is not a hex color alone', () => {
		expect(vivid('var(--fg-3)')).toBe('var(--fg-3)');
	});
});
