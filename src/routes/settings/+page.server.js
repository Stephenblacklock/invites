import { fail } from '@sveltejs/kit';
import { hashPassword, MIN_USER_PASSWORD, setSessionCookie, verifyPassword } from '#lib/server/auth.js';
import {
	getCalToken,
	getPasswordHash,
	getStations,
	renamePerson,
	resetCalToken,
	setEmail,
	setNotifyPrefs,
	setPasswordHash
} from '#lib/server/db.js';
import { mailConfigured } from '#lib/server/mail.js';

export function load({ locals, url }) {
	const stations = getStations(locals.person.id);
	return {
		feed: `${url.origin}/calendar/${getCalToken(locals.person.id)}.ics`,
		stations: { home: stations.home?.name ?? null, work: stations.work?.name ?? null },
		profile: {
			name: locals.person.name,
			email: locals.person.email ?? '',
			daily: !!locals.person.notify_daily,
			weekly: !!locals.person.notify_weekly
		},
		mailOn: mailConfigured()
	};
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const actions = {
	resetCalendar: ({ locals }) => {
		resetCalToken(locals.person.id);
	},
	name: async ({ locals, request }) => {
		const name = ((await request.formData()).get('name') ?? '').toString().trim().replace(/\s+/g, ' ');
		if (!name || name.length > 30) return fail(400, { where: 'name', error: 'Use 1 to 30 characters.' });
		if (renamePerson(locals.person.id, name) === 'taken') return fail(400, { where: 'name', error: 'Someone already has that name.' });
		return { where: 'name', ok: 'Saved.' };
	},
	email: async ({ locals, request }) => {
		const email = ((await request.formData()).get('email') ?? '').toString().trim();
		if (email && !EMAIL.test(email)) return fail(400, { where: 'email', error: 'That email doesn’t look right.' });
		if (setEmail(locals.person.id, email) === 'taken') return fail(400, { where: 'email', error: 'Someone already uses that email.' });
		return { where: 'email', ok: email ? 'Saved.' : 'Email removed.' };
	},
	password: async (event) => {
		const fd = await event.request.formData();
		const me = event.locals.person;
		if (!verifyPassword(fd.get('current'), getPasswordHash(me.id))) return fail(400, { where: 'password', error: 'Your current password isn’t right.' });
		const pw = (fd.get('password') ?? '').toString();
		if (pw.length < MIN_USER_PASSWORD) return fail(400, { where: 'password', error: `Use at least ${MIN_USER_PASSWORD} characters.` });
		if (pw !== (fd.get('confirm') ?? '').toString()) return fail(400, { where: 'password', error: 'The two passwords don’t match.' });
		// every other device is signed out; this one stays in
		setSessionCookie(event, me.id, setPasswordHash(me.id, hashPassword(pw)));
		return { where: 'password', ok: 'Password changed. Other devices have been signed out.' };
	},
	notify: async ({ locals, request }) => {
		const fd = await request.formData();
		setNotifyPrefs(locals.person.id, fd.get('daily') === 'on', fd.get('weekly') === 'on');
		return { where: 'notify', ok: 'Saved.' };
	}
};
