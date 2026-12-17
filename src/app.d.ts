import type { SafeUser } from '#lib/server/auth.ts';

declare global {
	namespace App {
		interface Locals {
			user: SafeUser | null;
			/** How this request was authenticated. */
			authVia: 'session' | 'token' | null;
		}
		interface PageState {
			/** The fullscreen player is open (a history entry, so Back closes it). */
			fullPlayer?: boolean;
		}
	}
}

export {};
