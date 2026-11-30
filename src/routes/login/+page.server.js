import { fail, redirect } from '@sveltejs/kit';
import { createFirstAdmin, createLoginToken, findLoginPerson, personCount } from '#lib/server/db.js';
import {
	clearLoginFailures,
	hashPassword,
	MIN_USER_PASSWORD,
	clientIp,
	loginBlocked,
	recordLoginFailure,
	setSessionCookie,
	verifyPassword
} from '#lib/server/auth.js';
import { appOrigin, mailConfigured, sendMail } from '#lib/server/mail.js';
import { getPerson } from '#lib/server/db.js';

export function load({ locals }) {
	if (locals.person) redirect(303, '/');
	return { canEmailLink: mailConfigured(), firstRun: personCount() === 0 };
}

const lastLink = new Map(); // person id -> time of last emailed link
const SAME = 'If that matches an account with an email address, a sign-in link is on its way.';

export const actions = {
	signin: async (event) => {
		const ip = clientIp(event);
		if (loginBlocked(ip)) return fail(429, { error: 'Too many attempts. Try again in a few minutes.' });
		const fd = await event.request.formData();
		const identifier = (fd.get('identifier') ?? '').toString();
		const p = findLoginPerson(identifier);
		const good = verifyPassword(fd.get('password'), p?.password_hash);
		if (!p || !good || p.disabled) {
			recordLoginFailure(ip);
			return fail(401, { error: 'That name or email and password don’t match.', identifier });
		}
		clearLoginFailures(ip);
		setSessionCookie(event, p.id, p.sess_epoch);
		redirect(303, '/');
	},
	// only on a brand-new install with nobody in it: the first account becomes the admin
	first: async (event) => {
		if (personCount() > 0) return fail(403, { error: 'Already set up.' });
		const fd = await event.request.formData();
		const name = (fd.get('name') ?? '').toString().trim().replace(/\s+/g, ' ');
		const pw = (fd.get('password') ?? '').toString();
		if (!name || name.length > 30) return fail(400, { error: 'Use 1 to 30 characters for your name.', identifier: name });
		if (pw.length < MIN_USER_PASSWORD) return fail(400, { error: `Use at least ${MIN_USER_PASSWORD} characters.`, identifier: name });
		const id = createFirstAdmin(name, hashPassword(pw));
		setSessionCookie(event, id, 0);
		redirect(303, '/');
	},
	link: async (event) => {
		const ip = clientIp(event);
		if (!mailConfigured()) return fail(400, { error: 'Email isn’t set up on this server yet.' });
		if (loginBlocked(ip)) return fail(429, { error: 'Too many attempts. Try again in a few minutes.' });
		const fd = await event.request.formData();
		const identifier = (fd.get('identifier') ?? '').toString();
		recordLoginFailure(ip); // counts towards the same limit so this can't be used to spam inboxes
		const p = findLoginPerson(identifier);
		const full = p && getPerson(p.id);
		if (full?.email && !p.disabled && Date.now() - (lastLink.get(p.id) ?? 0) > 60_000) {
			lastLink.set(p.id, Date.now());
			const token = createLoginToken(p.id);
			await sendMail({
				to: full.email,
				subject: 'Your Invites sign-in link',
				text: `Hi ${full.name},\n\nTap to sign in (the link works once, for 15 minutes):\n${appOrigin()}/login/link/${token}\n\nIf you didn't ask for this, ignore it.`
			});
		}
		return { sent: SAME, identifier };
	}
};
