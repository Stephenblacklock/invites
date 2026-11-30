import { fail, redirect } from '@sveltejs/kit';
import { consumeLoginToken, peekLoginToken } from '#lib/server/db.js';
import { setSessionCookie } from '#lib/server/auth.js';

// GET only previews, so mail scanners that open links don't use it up.
export function load({ params }) {
	const p = peekLoginToken(params.token);
	return p ? { name: p.name } : { name: null };
}

export const actions = {
	default: (event) => {
		const p = consumeLoginToken(event.params.token);
		if (!p) return fail(404, { error: 'That link has expired or was already used.' });
		setSessionCookie(event, p.id, p.sess_epoch);
		redirect(303, '/');
	}
};
