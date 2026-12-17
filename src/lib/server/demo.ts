import { asc, eq } from 'drizzle-orm';
import { db, schema } from './db';
import { config } from './config';
import { newId, newToken } from './id';
import type { Cookies } from '@sveltejs/kit';
import type { InspirationData, UserSettings } from './db/schema';

/**
 * The demo account: one shared account, opened from a secret link
 * (`/demo/<token>`) that signed-in people can copy from Settings.
 * It never signs in with a password and only sees its own demo projects.
 */

const LINK_KEY = 'demoLinkToken';
const PROJECTS_KEY = 'demoProjects';

function getSetting<T>(key: string): T | undefined {
	return db.select().from(schema.appSettings).where(eq(schema.appSettings.key, key)).get()?.value as T | undefined;
}

function setSetting(key: string, value: unknown) {
	db.insert(schema.appSettings)
		.values({ key, value })
		.onConflictDoUpdate({ target: schema.appSettings.key, set: { value } })
		.run();
}

export function demoUser() {
	return db.select().from(schema.users).where(eq(schema.users.isDemo, true)).get();
}

/** The secret part of the demo link, created on first use. */
export function demoLinkToken(): string {
	let token = getSetting<string>(LINK_KEY);
	if (!token) {
		token = newToken();
		setSetting(LINK_KEY, token);
	}
	return token;
}

/** Replace the link: anyone holding the old one can no longer open the demo. */
export function resetDemoLink() {
	setSetting(LINK_KEY, newToken());
	const u = demoUser();
	if (u) db.delete(schema.sessions).where(eq(schema.sessions.userId, u.id)).run();
}

export function isDemoLinkToken(token: string) {
	const current = getSetting<string>(LINK_KEY);
	if (!current || token.length !== current.length) return false;
	let diff = 0;
	for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ current.charCodeAt(i);
	return diff === 0;
}

// ── Per-visitor settings ────────────────────────────────────────────────────
// Everyone shares the demo account, so its Appearance and Music links choices
// live in a browser-session cookie instead of the account: they last until the
// visitor closes the browser and never affect anyone else.

const PREFS_COOKIE = 'mp_demo_prefs';
const DEMO_PREFS = {
	theme: ['system', 'dark', 'light'],
	motion: ['on', 'mobile-off', 'off'],
	bgEffects: ['on', 'mobile-off', 'off'],
	musicService: ['apple', 'spotify'],
	timeline: ['line', 'waveform']
} as const;
export const DEMO_PREF_KEYS = Object.keys(DEMO_PREFS) as (keyof typeof DEMO_PREFS)[];

function cleanPrefs(raw: unknown): Partial<UserSettings> {
	const out: Record<string, string> = {};
	if (!raw || typeof raw !== 'object') return out;
	for (const key of DEMO_PREF_KEYS) {
		const v = (raw as Record<string, unknown>)[key];
		if ((DEMO_PREFS[key] as readonly unknown[]).includes(v)) out[key] = v as string;
	}
	return out as Partial<UserSettings>;
}

export function readDemoPrefs(cookies: Cookies): Partial<UserSettings> {
	try {
		return cleanPrefs(JSON.parse(cookies.get(PREFS_COOKIE) ?? '{}'));
	} catch {
		return {};
	}
}

export function writeDemoPrefs(cookies: Cookies, prefs: Partial<UserSettings>, secure: boolean) {
	// No expiry: a session cookie, gone when the browser closes.
	cookies.set(PREFS_COOKIE, JSON.stringify(cleanPrefs(prefs)), { path: '/', httpOnly: true, sameSite: 'lax', secure });
}

/** Projects owned by the demo account never notify Discord. */
export function isDemoProject(projectId: string) {
	const row = db
		.select({ isDemo: schema.users.isDemo })
		.from(schema.projects)
		.innerJoin(schema.users, eq(schema.users.id, schema.projects.ownerId))
		.where(eq(schema.projects.id, projectId))
		.get();
	return !!row?.isDemo;
}

/** Create the demo account and its projects if they're missing. Safe to run on every start. */
export function syncDemo() {
	if (!config.demoAccount) return;
	let user = demoUser();
	// Settings never stay on the shared account (each visitor keeps their own in a cookie).
	if (user && Object.keys(user.settings ?? {}).length) {
		db.update(schema.users).set({ settings: {} }).where(eq(schema.users.id, user.id)).run();
	}
	if (!user) {
		const taken = db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.username, 'demo')).get();
		user = {
			id: newId(),
			username: taken ? `demo_${newId(4)}` : 'demo',
			name: 'Demo',
			email: null,
			// Not a valid hash: password sign-in can never succeed for this account.
			passwordHash: '!demo-account',
			isAdmin: false,
			isDemo: true,
			discordUserId: null,
			settings: {},
			createdAt: Date.now()
		};
		db.insert(schema.users).values(user).run();
		console.log('[music-projects] Created the demo account. Share its link from Settings → Demo account.');
	}
	demoLinkToken();

	const ids = getSetting<Record<string, string>>(PROJECTS_KEY) ?? {};
	let changed = false;
	demoProjects.forEach((seed, i) => {
		const existing = ids[seed.key] && db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, ids[seed.key])).get();
		if (existing) return;
		// Earlier seeds get later timestamps so they list first (newest first).
		ids[seed.key] = createProject(user.id, seed, Date.now() - (i + 1) * 60_000);
		changed = true;
	});
	if (changed) setSetting(PROJECTS_KEY, ids);
}

// ── Seed content ────────────────────────────────────────────────────────────

type SeedTodo = string | { text: string; done?: boolean; at?: number };
type SeedTrack = {
	title: string;
	icon: string;
	status: string;
	/** Days from today; negative is in the past. */
	start?: number;
	due?: number;
	description: string;
	todos?: SeedTodo[];
	comments?: { body: string; at?: number }[];
};
type SeedCanvasItem = { key: string; data: InspirationData; type: 'text' | 'audio'; x: number; y: number; w: number; h: number };
type SeedProject = {
	key: string;
	name: string;
	status: string;
	description: string;
	tracks: SeedTrack[];
	canvas: SeedCanvasItem[];
	connections: { from: string; fromSide: schema.ConnectionSide; to: string; toSide: schema.ConnectionSide; style: schema.ConnectionStyle }[];
};

const demoProjects: SeedProject[] = [
	{
		key: 'beethoven5',
		name: 'Beethoven: Symphony No. 5',
		status: 'In Progress',
		description:
			'Symphony No. 5 in C minor, Op. 67 (1804–1808). Four movements built from one four-note cell, travelling from C minor struggle to C major triumph. Premiered in Vienna, 22 December 1808.',
		tracks: [
			{
				title: 'I. Allegro con brio',
				icon: 'bolt',
				status: 'Done',
				start: -42,
				due: -14,
				description:
					'Sonata form in C minor, 2/4. The short-short-short-long motto opens the work and drives almost every bar. The horn call bridges to the lyrical second theme in E-flat; the recapitulation pauses for a brief oboe cadenza.',
				todos: [
					{ text: 'Balance the opening fermatas: hold the second one longer', done: true },
					{ text: 'Horns: bring out the E-flat bridge call', done: true, at: 59 },
					{ text: 'Oboe cadenza: keep it free, not slow', done: true, at: 268 }
				],
				comments: [
					{ body: 'The motto lands much harder now that the strings are tighter on the pickups.', at: 2 },
					{ body: 'Love the oboe cadenza here, it breathes.', at: 268 }
				]
			},
			{
				title: 'II. Andante con moto',
				icon: 'feather',
				status: 'Polishing',
				start: -21,
				due: 6,
				description:
					'Double variations in A-flat major, 3/8. Violas and cellos sing the first theme; the second swells into a C major fanfare in the brass, a preview of the finale.',
				todos: [
					'Violas and cellos: warmer, less vibrato on the opening theme',
					{ text: 'Trumpets: the C major fanfare should feel like a door opening', at: 80 },
					{ text: 'Tidy the woodwind dialogue before the coda', done: true }
				],
				comments: [{ body: 'Could the brass fanfare arrive a touch softer the first time, so the return has somewhere to go?', at: 80 }]
			},
			{
				title: 'III. Scherzo: Allegro',
				icon: 'ghost',
				status: 'Waiting Feedback',
				start: -10,
				due: 3,
				description:
					'C minor, 3/4. Low strings creep up from the dark, then the horns hammer out the motto. The trio is a scrambling fugato for cellos and basses; the hushed return leads straight into the finale without a break.',
				todos: [
					'Cellos and basses: clean fugato entries in the trio',
					{ text: 'Pizzicato return: quieter, almost a whisper', at: 230 },
					'Timpani: shape the long crescendo into the finale'
				]
			},
			{
				title: 'IV. Allegro',
				icon: 'sunrise',
				status: 'Writing',
				start: -2,
				due: 18,
				description:
					'C major, 4/4. The finale bursts in with full orchestra, adding piccolo, contrabassoon and three trombones for the first time in a symphony. The scherzo’s ghost returns before the triumphant coda.',
				todos: ['Add piccolo, contrabassoon and trombones to the orchestration', 'Decide how long the final C major chords should ring', 'Presto coda: check tempo against the click']
			}
		],
		canvas: [
			{
				key: 'motto',
				type: 'text',
				data: { text: 'Short – short – short – long.\nG G G E♭. Everything grows from this.' },
				x: 40,
				y: 40,
				w: 260,
				h: 140
			},
			{
				key: 'arc',
				type: 'text',
				data: { text: 'The arc: C minor → C major.\nFate knocking at the door, then a way through it.' },
				x: 360,
				y: 40,
				w: 280,
				h: 140
			},
			{
				key: 'ref1',
				type: 'audio',
				data: { title: 'Symphony No. 5 in C Minor, Op. 67', artist: 'Ludwig van Beethoven' },
				x: 40,
				y: 240,
				w: 280,
				h: 76
			},
			{
				key: 'premiere',
				type: 'text',
				data: { text: 'Premiere: Theater an der Wien, 22 Dec 1808. Same concert as the Sixth Symphony and the Choral Fantasy.' },
				x: 360,
				y: 240,
				w: 280,
				h: 130
			}
		],
		connections: [
			{ from: 'motto', fromSide: 'right', to: 'arc', toSide: 'left', style: 'arrow' },
			{ from: 'arc', fromSide: 'bottom', to: 'premiere', toSide: 'top', style: 'dotted' }
		]
	},
	{
		key: 'planets',
		name: 'Holst: The Planets',
		status: 'Not Started',
		description:
			'The Planets, Op. 32 (1914–1917). A suite of seven movements, each a character study of a planet’s astrological personality rather than its astronomy. Earth is absent; Pluto wasn’t found until 1930.',
		tracks: [
			{
				title: 'Mars, the Bringer of War',
				icon: 'swords',
				status: 'Mixing',
				start: -30,
				due: 4,
				description: 'Relentless 5/4 ostinato, col legno strings and snarling brass. Finished just before the First World War began.',
				todos: [{ text: 'Col legno strings: more wood, less pitch', done: true }, { text: 'Brass at the climax: wider stereo', at: 150 }, 'Last chords: cut cleanly, no reverb tail'],
				comments: [{ body: 'The 5/4 ostinato is perfect. It never lets you settle.', at: 12 }]
			},
			{
				title: 'Venus, the Bringer of Peace',
				icon: 'flower',
				status: 'Polishing',
				start: -25,
				due: 9,
				description: 'Calm answer to Mars: a solo horn, rising flutes, celesta and harps, and a tender violin solo.',
				todos: ['Horn solo: softer entrance', { text: 'Celesta and harps: bring forward slightly', at: 95 }]
			},
			{
				title: 'Mercury, the Winged Messenger',
				icon: 'wind',
				status: 'Needs Revisions',
				start: -12,
				due: 2,
				description: 'The fastest movement: a scherzo flickering between B-flat and E, with bitonal flashes passed around the orchestra.',
				todos: ['Tighten the hand-offs between woodwinds and strings', 'Celesta: too buried in the middle section'],
				comments: [{ body: 'Feels a little heavy. Can we thin the strings so it flies?', at: 40 }]
			},
			{
				title: 'Jupiter, the Bringer of Jollity',
				icon: 'crown',
				status: 'Done',
				start: -60,
				due: -20,
				description: 'Bustling dances and, at its centre, the broad tune later set as the hymn “I Vow to Thee, My Country”.',
				todos: [{ text: 'Central tune: let the strings and horns sing it in full', done: true }, { text: 'Final pages: check the brass tuning', done: true }]
			},
			{
				title: 'Saturn, the Bringer of Old Age',
				icon: 'hourglass',
				status: 'Sketching',
				start: -5,
				due: 21,
				description: 'Holst’s own favourite. Ticking chords like a slow clock, a heavy procession, then calm acceptance and bells.',
				todos: ['Tolling bells: find the right sample', 'Flutes and harps: keep the opening clock steady']
			},
			{
				title: 'Uranus, the Magician',
				icon: 'wand',
				status: 'Writing',
				start: -3,
				due: 24,
				description: 'A four-note spell (G, E-flat, A, B) thunders out in the brass, followed by a mischievous bassoon dance and an organ glissando.',
				todos: ['Organ glissando: plan the registration', 'Bassoon dance: more swagger']
			},
			{
				title: 'Neptune, the Mystic',
				icon: 'moonstar',
				status: 'Not Started',
				start: 7,
				due: 35,
				description: 'Quiet, floating harmonies in 5/4, ending with an offstage women’s choir that fades into silence.',
				todos: ['Book the women’s choir', 'Plan the fade: the choir should vanish, not stop', 'Celesta and harps: shimmer']
			}
		],
		canvas: [
			{
				key: 'idea',
				type: 'text',
				data: { text: 'Seven planets, seven personalities.\nAstrology, not astronomy.' },
				x: 40,
				y: 40,
				w: 260,
				h: 120
			},
			{
				key: 'order',
				type: 'text',
				data: { text: 'Order: Mars → Venus → Mercury → Jupiter → Saturn → Uranus → Neptune.\nNo Earth. Pluto came later (1930).' },
				x: 360,
				y: 40,
				w: 300,
				h: 140
			},
			{
				key: 'ref',
				type: 'audio',
				data: { title: 'The Planets, Op. 32', artist: 'Gustav Holst' },
				x: 40,
				y: 220,
				w: 280,
				h: 76
			},
			{
				key: 'ending',
				type: 'text',
				data: { text: 'Neptune ends with the choir behind a closed door, repeating until the sound is lost in the distance.' },
				x: 360,
				y: 240,
				w: 300,
				h: 130
			}
		],
		connections: [
			{ from: 'idea', fromSide: 'right', to: 'order', toSide: 'left', style: 'arrow' },
			{ from: 'order', fromSide: 'bottom', to: 'ending', toSide: 'top', style: 'dotted' }
		]
	}
];

const DAY = 24 * 60 * 60 * 1000;
const isoDay = (offset: number) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);

function createProject(ownerId: string, seed: SeedProject, base: number): string {
	const statusRows = db.select().from(schema.statuses).orderBy(asc(schema.statuses.sortOrder)).all();
	const statusId = (scope: 'project' | 'track', name: string) => {
		const inScope = statusRows.filter((s) => s.scope === scope);
		return (inScope.find((s) => s.name.toLowerCase() === name.toLowerCase()) ?? inScope[0])?.id ?? null;
	};

	const projectId = newId();
	// Space out creation times so tracks, todos and comments sort in seed order.
	let clock = base;
	const tick = () => (clock += 1000);

	db.transaction((tx) => {
		tx.insert(schema.projects)
			.values({ id: projectId, name: seed.name, description: seed.description, statusId: statusId('project', seed.status), ownerId, createdAt: tick() })
			.run();
		tx.insert(schema.projectMembers).values({ projectId, userId: ownerId, role: 'owner' }).run();

		seed.tracks.forEach((t, i) => {
			const trackId = newId();
			tx.insert(schema.tracks)
				.values({
					id: trackId,
					projectId,
					title: t.title,
					icon: t.icon,
					statusId: statusId('track', t.status),
					startDate: t.start != null ? isoDay(t.start) : null,
					dueDate: t.due != null ? isoDay(t.due) : null,
					description: t.description,
					sortOrder: i + 1,
					createdAt: tick()
				})
				.run();
			if (t.todos?.length) {
				const checklistId = newId();
				tx.insert(schema.checklists).values({ id: checklistId, trackId, title: 'To do', sortOrder: 1, createdAt: tick() }).run();
				tx.insert(schema.todos)
					.values(
						t.todos.map((todo) => {
							const o = typeof todo === 'string' ? { text: todo } : todo;
							return { id: newId(), checklistId, text: o.text, done: !!o.done, timestampSec: o.at ?? null, createdAt: tick() };
						})
					)
					.run();
			}
			for (const c of t.comments ?? []) {
				tx.insert(schema.comments)
					.values({ id: newId(), projectId, trackId, authorId: ownerId, body: c.body, timestampSec: c.at ?? null, createdAt: tick() })
					.run();
			}
		});

		const ids = new Map<string, string>();
		seed.canvas.forEach((item, z) => {
			const id = newId();
			ids.set(item.key, id);
			tx.insert(schema.inspirations)
				.values({ id, projectId, trackId: null, type: item.type, data: item.data, x: item.x, y: item.y, w: item.w, h: item.h, z, createdAt: tick() })
				.run();
		});
		for (const c of seed.connections) {
			tx.insert(schema.connections)
				.values({ id: newId(), projectId, fromId: ids.get(c.from)!, fromSide: c.fromSide, toId: ids.get(c.to)!, toSide: c.toSide, style: c.style })
				.run();
		}
	});
	return projectId;
}
