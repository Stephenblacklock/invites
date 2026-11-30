import { fail, redirect } from '@sveltejs/kit';
import { setSessionCookie } from '#lib/server/auth.js';
import { findPersonByName, markInviteUsed, openInvite, personByInviteToken, redeemInvite } from '#lib/server/db.js';

// GET only shows what the link is for; signing in needs a tap (POST) so link previews and scanners don't use it up.
export function load({ params }) {
	const inv = openInvite(params.token);
	if (inv?.event_id) redirect(303, `/s/${params.token}`);
	if (inv) return { mode: 'new', name: null };
	const person = personByInviteToken(params.token);
	if (!person) return { mode: 'dead', name: null };
	// once someone has a password their link no longer signs in, so a forwarded link is harmless
	return person.has_password ? { mode: 'account', name: person.name } : { mode: 'back', name: person.name };
}

export const actions = {
	default: async (event) => {
		const invite = openInvite(event.params.token);
		if (invite?.event_id) redirect(303, `/s/${event.params.token}`);
		if (invite) {
			const fd = await event.request.formData();
			const name = (fd.get('name') ?? '').toString().trim().replace(/\s+/g, ' ');
			if (!name) return fail(400, { error: 'Type your name first.', name });
			if (name.length > 30) return fail(400, { error: 'Keep it under 30 characters.', name });
			if (findPersonByName(name)) return fail(400, { error: 'Someone already has that name. Add a surname or initial.', name });
			let id;
			try {
				id = redeemInvite(invite.id, name);
			} catch {
				return fail(404, { error: 'This invite has already been used. Ask Stephen for a new one.' });
			}
			setSessionCookie(event, id, 0);
			redirect(303, '/');
		}
		const person = personByInviteToken(event.params.token);
		if (!person) return fail(404, { error: 'This link has been switched off. Ask Stephen for a new one.' });
		if (person.has_password) return fail(403, { error: 'This account is set up. Sign in with your name and password.' });
		markInviteUsed(person.id);
		setSessionCookie(event, person.id, person.sess_epoch);
		redirect(303, '/');
	}
};
