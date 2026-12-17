/**
 * Status colors: the stored palette stays muted; at display time each color is
 * made a little more vivid, and status pills get text and fill colors that are
 * worked out (in OKLCH, same hue) to stay readable whatever is behind them.
 */

type Oklch = { l: number; c: number; h: number };
type Rgb = [number, number, number]; // 0–1, sRGB

/** How much more chroma ("saturation") statuses get on screen. */
export const VIVID = 1.2;

/** WCAG AA for normal-size text; pills use 12.5–13px text. */
export const MIN_CONTRAST = 4.5;

// ── Conversions (OKLab by Björn Ottosson) ───────────────────────────────────

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

export function parseHex(hex: string): Rgb | null {
	const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
	if (!m) return null;
	const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1];
	return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
}

export function toHex([r, g, b]: Rgb): string {
	return '#' + [r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
}

export function rgbToOklch([r, g, b]: Rgb): Oklch {
	const [lr, lg, lb] = [r, g, b].map(toLinear);
	const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
	const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
	const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
	const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
	const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
	const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
	return { l: L, c: Math.hypot(a, bb), h: (Math.atan2(bb, a) * 180) / Math.PI };
}

function oklchToLinear({ l, c, h }: Oklch): Rgb {
	const a = c * Math.cos((h * Math.PI) / 180);
	const b = c * Math.sin((h * Math.PI) / 180);
	const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
		-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
		-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_
	];
}

/** OKLCH → sRGB, lowering chroma (keeping hue and lightness) until it fits the gamut. */
export function oklchToRgb(color: Oklch): Rgb {
	const inGamut = (rgb: Rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
	let lin = oklchToLinear(color);
	if (!inGamut(lin)) {
		let lo = 0;
		let hi = color.c;
		for (let i = 0; i < 20; i++) {
			const mid = (lo + hi) / 2;
			if (inGamut(oklchToLinear({ ...color, c: mid }))) lo = mid;
			else hi = mid;
		}
		lin = oklchToLinear({ ...color, c: lo });
	}
	return lin.map((v) => toGamma(Math.min(1, Math.max(0, v)))) as Rgb;
}

// ── Contrast (WCAG 2) ───────────────────────────────────────────────────────

const luminance = ([r, g, b]: Rgb) => 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

export function contrast(a: Rgb, b: Rgb) {
	const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
}

/** A translucent fill as it looks over a given backdrop. */
const over = (fill: Rgb, alpha: number, backdrop: Rgb): Rgb => fill.map((v, i) => v * alpha + backdrop[i] * (1 - alpha)) as Rgb;

// ── Public helpers ──────────────────────────────────────────────────────────

const cache = new Map<string, unknown>();
function memo<T>(key: string, make: () => T): T {
	if (!cache.has(key)) cache.set(key, make());
	return cache.get(key) as T;
}

/** The status color as shown on screen (dots, swatches): ~20% more chroma. */
export function vivid(hex: string): string {
	return memo(`v${hex}`, () => {
		const rgb = parseHex(hex);
		if (!rgb) return hex;
		const c = rgbToOklch(rgb);
		return toHex(oklchToRgb({ ...c, c: c.c * VIVID }));
	});
}

export type PillTone = { bg: string; fg: string; dot: string };
export type PillColors = { dark: PillTone; light: PillTone };

/** Opacity of the pill fill. The rest lets the glass behind show through a little. */
export const PILL_ALPHA = 0.67;

const TONES = {
	// Deep tinted fill, light tinted text: for the dark theme and over photos.
	dark: { bgL: 0.18, bgC: 0.55, fgL: 0.88, step: 0.02 },
	// Pale tinted fill, deep tinted text: for the light theme.
	light: { bgL: 0.94, bgC: 0.45, fgL: 0.44, step: -0.02 }
};

function tone(base: Oklch, kind: keyof typeof TONES): PillTone {
	const t = TONES[kind];
	const c = base.c * VIVID;
	const bgRgb = oklchToRgb({ l: t.bgL, c: Math.min(c * t.bgC, 0.07), h: base.h });
	// The fill is slightly see-through, so check the text against it over both
	// extremes (white and black behind) and it holds up over any background.
	const seen = [over(bgRgb, PILL_ALPHA, [1, 1, 1]), over(bgRgb, PILL_ALPHA, [0, 0, 0])];
	let l = t.fgL;
	let fg = oklchToRgb({ l, c, h: base.h });
	while (Math.min(...seen.map((s) => contrast(fg, s))) < MIN_CONTRAST && l > 0.05 && l < 0.99) {
		l += t.step;
		fg = oklchToRgb({ l, c, h: base.h });
	}
	const dot = oklchToRgb({ l: kind === 'dark' ? Math.max(base.l, 0.72) : Math.min(base.l, 0.62), c: c * 1.1, h: base.h });
	const a = Math.round(PILL_ALPHA * 255).toString(16).padStart(2, '0');
	return { bg: toHex(bgRgb) + a, fg: toHex(fg), dot: toHex(dot) };
}

/** Fill, text and dot colors for a status pill, for both themes. */
export function pillColors(hex: string | null | undefined): PillColors {
	// "No status": a neutral grey (same rules, no hue).
	const key = hex ?? '#9a9a9a';
	return memo(`p${key}`, () => {
		const base = rgbToOklch(parseHex(key) ?? [0.6, 0.6, 0.6]);
		if (!hex) base.c = 0;
		return { dark: tone(base, 'dark'), light: tone(base, 'light') };
	});
}

/** Inline CSS variables consumed by `.status-pill` in app.css. */
export function pillStyle(hex: string | null | undefined): string {
	const { dark, light } = pillColors(hex);
	return [
		`--sp-bg-d:${dark.bg}`,
		`--sp-fg-d:${dark.fg}`,
		`--sp-dot-d:${dark.dot}`,
		`--sp-bg-l:${light.bg}`,
		`--sp-fg-l:${light.fg}`,
		`--sp-dot-l:${light.dot}`
	].join(';');
}
