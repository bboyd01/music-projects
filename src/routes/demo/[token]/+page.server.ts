import { error, redirect } from '@sveltejs/kit';
import { config } from '#lib/server/config.ts';
import { createSession, destroySession, SESSION_COOKIE } from '#lib/server/auth.ts';
import { demoUser, isDemoLinkToken } from '#lib/server/demo.ts';

function demoFor(token: string) {
	const user = config.demoAccount && isDemoLinkToken(token) ? demoUser() : undefined;
	if (!user) error(404, 'This demo link isn’t valid any more. Ask for a new one.');
	return user;
}

/**
 * Opening the shared link signs straight into the demo account.
 * Someone already signed in to a real account is asked first, so a click
 * on their own link doesn't quietly sign them out.
 */
export function load({ params, locals, cookies, url }) {
	const demo = demoFor(params.token);
	if (locals.user?.id === demo.id) redirect(303, '/projects');
	if (locals.user) return { signedInAs: locals.user.name };
	createSession(demo.id, cookies, url.protocol === 'https:');
	redirect(303, '/projects');
}

export const actions = {
	default: ({ params, cookies, url }) => {
		const demo = demoFor(params.token);
		destroySession(cookies.get(SESSION_COOKIE), cookies);
		createSession(demo.id, cookies, url.protocol === 'https:');
		redirect(303, '/projects');
	}
};
