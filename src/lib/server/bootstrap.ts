import { count, eq, isNull } from 'drizzle-orm';
import { db, runMigrations, schema } from './db';
import { config } from './config';
import { newId } from './id';
import { computePeaks } from './waveform';
import { audioPath } from './audio';
import { hashPassword, purgeExpiredSessions } from './auth';
import { syncDemo } from './demo';
import { defaultProjectStatuses, defaultTrackStatuses } from '#lib/palette.ts';

let done = false;

export async function bootstrap() {
	if (done) return;
	done = true;
	runMigrations();

	const [{ n }] = db.select({ n: count() }).from(schema.statuses).all();
	if (n === 0) {
		const rows = [
			...defaultProjectStatuses.map((s, i) => ({ ...s, scope: 'project' as const, sortOrder: i })),
			...defaultTrackStatuses.map((s, i) => ({ ...s, scope: 'track' as const, sortOrder: i }))
		].map((s) => ({ id: newId(), isDone: false, ...s }));
		db.insert(schema.statuses).values(rows).run();
	}

	const [{ u }] = db.select({ u: count() }).from(schema.users).all();
	if (u === 0) {
		if (!config.adminEmail || !config.adminPassword) {
			console.warn(
				'[music-projects] No users exist. Set ADMIN_EMAIL and ADMIN_PASSWORD and restart to create the first admin account.'
			);
			return;
		}
		const email = config.adminEmail.toLowerCase();
		db.insert(schema.users)
			.values({
				id: newId(),
				email,
				username: email.split('@')[0].replace(/[^a-z0-9_]/g, '') || 'admin',
				name: config.adminName,
				passwordHash: await hashPassword(config.adminPassword),
				isAdmin: true
			})
			.run();
		console.log(`[music-projects] Created admin account ${email}`);
	}

	syncDemo();
	purgeExpiredSessions();
	backfillPeaks();
}

/**
 * Compute waveform peaks for audio uploaded before waveforms existed.
 * Runs in the background one file at a time, so startup and requests aren't blocked.
 */
function backfillPeaks() {
	const pending = db
		.select({ id: schema.audioFiles.id, path: schema.audioFiles.path })
		.from(schema.audioFiles)
		.where(isNull(schema.audioFiles.peaks))
		.all();
	if (!pending.length) return;
	let done = 0;
	const next = async () => {
		const item = pending.shift();
		if (!item) {
			if (done) console.log(`[music-projects] Waveforms ready for ${done} existing audio file(s).`);
			return;
		}
		const peaks = await computePeaks(audioPath(item.path)).catch(() => null);
		if (peaks) {
			db.update(schema.audioFiles).set({ peaks }).where(eq(schema.audioFiles.id, item.id)).run();
			done++;
		}
		setTimeout(next, 50);
	};
	setTimeout(next, 2000);
}
