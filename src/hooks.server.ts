import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { bootstrap } from '#lib/server/bootstrap.ts';
import { SESSION_COOKIE, toSafeUser, validateSession } from '#lib/server/auth.ts';
import { userForBearer } from '#lib/server/tokens.ts';
import { readDemoPrefs } from '#lib/server/demo.ts';

// /s/… are read-only share links; they check their own access (see share.ts).
const PUBLIC_PATHS = ['/login', '/demo', '/s', '/api/health'];

/** Writes the demo account may not make (everything else follows its project role). */
function demoBlocked(path: string, method: string) {
	return (
		path === '/settings' || // profile, password and people forms
		path.startsWith('/api/me/tokens') || // API tokens (/api/me/settings limits itself)
		path.startsWith('/api/statuses') ||
		path.startsWith('/api/backgrounds') ||
		/^\/api\/projects\/[^/]+\/members$/.test(path) || // sharing
		(method === 'DELETE' && /^\/api\/projects\/[^/]+$/.test(path)) // deleting a project
	);
}

export const handle: Handle = async ({ event, resolve }) => {
	await bootstrap();

	const token = event.cookies.get(SESSION_COOKIE);
	const user = validateSession(token);
	event.locals.user = user ? toSafeUser(user) : null;
	event.locals.authVia = user ? 'session' : null;
	// Demo visitors' own Appearance and Music links choices (never saved to the shared account).
	if (event.locals.user?.isDemo) event.locals.user.settings = { ...readDemoPrefs(event.cookies) };

	const path = event.url.pathname;

	// Scripts (e.g. the REAPER uploader) authenticate API calls with a personal token.
	if (!event.locals.user && path.startsWith('/api/')) {
		const tokenUser = userForBearer(event.request.headers.get('authorization'));
		if (tokenUser) {
			event.locals.user = toSafeUser(tokenUser);
			event.locals.authVia = 'token';
		}
	}
	const isPublic =
		PUBLIC_PATHS.some((p) => path === p || path.startsWith(p + '/')) ||
		path.startsWith('/backgrounds/') ||
		path.startsWith('/_app/');

	if (!event.locals.user && !isPublic) {
		if (path.startsWith('/api/') || path.startsWith('/files/')) {
			return new Response(JSON.stringify({ message: 'Not signed in' }), {
				status: 401,
				headers: { 'content-type': 'application/json' }
			});
		}
		redirect(303, `/login?next=${encodeURIComponent(path + event.url.search)}`);
	}

	// The shared demo account works like any member of its own projects, but can't
	// change account-level things: most settings, profile, tokens, sharing, Discord.
	if (event.locals.user?.isDemo && !['GET', 'HEAD', 'OPTIONS'].includes(event.request.method) && demoBlocked(path, event.request.method)) {
		return new Response(JSON.stringify({ message: 'The demo account can’t change this' }), {
			status: 403,
			headers: { 'content-type': 'application/json' }
		});
	}

	const settings = event.locals.user?.settings ?? {};
	const theme = settings.theme ?? 'system';
	const motion = settings.motion ?? 'on';
	const bgfx = settings.bgEffects ?? 'on';

	return resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace('%mp.theme%', theme).replace('%mp.motion%', motion).replace('%mp.bgfx%', bgfx)
	});
};
