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
import { calendarStatus, connectCalendar, disconnectCalendar, refreshCalendar, unhideClashes } from '#lib/server/calfeed.js';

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
		mailOn: mailConfigured(),
		cal: calendarStatus(locals.person.id)
	};
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const actions = {
	// a private iCal link to read for clashes; checked now, kept encrypted, never shown back
	calLink: async ({ locals, request }) => {
		const link = ((await request.formData()).get('link') ?? '').toString().trim();
		if (!link) return fail(400, { where: 'cal', error: 'Paste your calendar\u2019s private iCal link.' });
		try {
			const n = await connectCalendar(locals.person.id, link);
			return { where: 'cal', ok: `Connected: ${n} busy entr${n === 1 ? 'y' : 'ies'} in the next 9 months.` };
		} catch (e) {
			return fail(400, { where: 'cal', error: e.message || 'Couldn\u2019t read that link.' });
		}
	},
	calRefresh: async ({ locals }) => {
		const st = calendarStatus(locals.person.id);
		if (st.checked_at && Date.now() - new Date(st.checked_at.replace(' ', 'T') + 'Z').getTime() < 60_000) return { where: 'cal', ok: 'Already up to date.' };
		try {
			await refreshCalendar(locals.person.id);
			return { where: 'cal', ok: 'Updated.' };
		} catch (e) {
			return fail(400, { where: 'cal', error: e.message });
		}
	},
	calRemove: ({ locals }) => {
		disconnectCalendar(locals.person.id);
		return { where: 'cal', ok: 'Disconnected, and your busy times are deleted.' };
	},
	calUnhide: ({ locals }) => {
		unhideClashes(locals.person.id);
		return { where: 'cal', ok: 'Showing all clashes again.' };
	},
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
