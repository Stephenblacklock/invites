import { fail, redirect } from '@sveltejs/kit';
import { hashPassword, MIN_USER_PASSWORD, setSessionCookie } from '#lib/server/auth.js';
import { setEmail, setPasswordHash } from '#lib/server/db.js';

const safeNext = (n) => (/^\/events\/\d+$/.test(n ?? '') ? n : '/');

export function load({ locals, url }) {
	if (locals.person?.has_password) redirect(303, safeNext(url.searchParams.get('next')));
	return { name: locals.person.name };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const actions = {
	default: async (event) => {
		const me = event.locals.person;
		const fd = await event.request.formData();
		const pw = (fd.get('password') ?? '').toString();
		const email = (fd.get('email') ?? '').toString().trim();
		if (pw.length < MIN_USER_PASSWORD) return fail(400, { error: `Use at least ${MIN_USER_PASSWORD} characters.`, email });
		if (pw !== (fd.get('confirm') ?? '').toString()) return fail(400, { error: 'The two passwords don’t match.', email });
		if (email && !EMAIL.test(email)) return fail(400, { error: 'That email doesn’t look right.', email });
		if (email && setEmail(me.id, email) === 'taken') return fail(400, { error: 'Someone already uses that email.', email });
		const epoch = setPasswordHash(me.id, hashPassword(pw));
		setSessionCookie(event, me.id, epoch);
		redirect(303, safeNext(event.url.searchParams.get('next')));
	}
};
