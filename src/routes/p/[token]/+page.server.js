import { fail, redirect } from '@sveltejs/kit';
import { setSessionCookie } from '#lib/server/auth.js';
import { limiter } from '#lib/server/limit.js';
import { resolveImage } from '#lib/server/images.js';
import { getClub } from '#lib/server/db.js';
import {
	MAX_OPTIONS,
	addOption,
	answeredCount,
	createGuest,
	guestByToken,
	guestToPerson,
	isOpen,
	pendingOptions,
	pollByToken,
	suggestionsLeft,
	totalOptions,
	validateOption
} from '#lib/server/polls.js';

const guestMakerOk = limiter(15, 60 * 60_000);
const cookieName = (poll) => `pg_${poll.id}`;

/** Who is voting: a signed-in member, a guest with this poll's cookie, or nobody yet. */
function whoVotes(event, poll) {
	if (event.locals.person) return { kind: 'person', personId: event.locals.person.id, name: event.locals.person.name };
	const guest = guestByToken(poll.id, event.cookies.get(cookieName(poll)));
	if (guest && !guest.person_id) return { kind: 'guest', guestId: guest.id, name: guest.name };
	return null;
}

export function load(event) {
	const poll = pollByToken(event.params.token);
	if (!poll) return { mode: 'dead' };
	const voter = whoVotes(event, poll);
	const open = isOpen(poll);
	const base = { poll: { title: poll.title, description: poll.description, club: poll.club_name, closes_at: poll.closes_at }, token: event.params.token };
	const member = voter?.kind === 'person' ? !!getClub(poll.club_id, voter.personId)?.joined : false;
	if (!open) return { ...base, mode: 'closed', member, pollId: poll.id, signedIn: voter?.kind === 'person' };
	if (!voter) return { ...base, mode: poll.guests_on ? 'name' : 'off' };
	const pending = pendingOptions(poll.id, voter);
	const mine = event.locals.person ? { personId: voter.personId } : { guestId: voter.guestId };
	return {
		...base,
		mode: 'vote',
		voter: { kind: voter.kind, name: voter.name },
		member,
		pollId: poll.id,
		pending,
		answered: answeredCount(poll.id, mine),
		total: totalOptions(poll.id),
		canAdd: suggestionsLeft(poll, mine) !== 0 && totalOptions(poll.id) < MAX_OPTIONS,
		// guests who already have no account can be offered one at the end
		canSignUp: voter.kind === 'guest' && poll.signups < 10
	};
}

export const actions = {
	// a guest says who they are
	name: async (event) => {
		const poll = pollByToken(event.params.token);
		if (!poll) return fail(404, { error: 'This link is not valid any more.' });
		if (event.locals.person) redirect(303, `/p/${event.params.token}`);
		if (!guestMakerOk(event.getClientAddress())) return fail(429, { error: 'Too many guests from here. Try again later.' });
		const fd = await event.request.formData();
		const name = (fd.get('name') ?? '').toString();
		const r = createGuest(poll, name);
		if (r.error) return fail(400, { error: r.error, name });
		event.cookies.set(cookieName(poll), r.guest.token, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: event.url.protocol === 'https:',
			maxAge: 60 * 60 * 24 * 90
		});
		redirect(303, `/p/${event.params.token}`);
	},
	// a new option, from the last card
	add: async (event) => {
		const poll = pollByToken(event.params.token);
		if (!poll) return fail(404, { addError: 'This link is not valid any more.' });
		const voter = whoVotes(event, poll);
		if (!voter) return fail(403, { addError: 'Say who you are first.' });
		const fd = await event.request.formData();
		const v = validateOption({ title: fd.get('title'), note: fd.get('note'), link: fd.get('link') });
		if (v.error) return fail(400, { addError: v.error, draft: Object.fromEntries([...fd].filter(([, x]) => typeof x === 'string')) });
		const img = await resolveImage({ file: fd.get('image'), url: fd.get('image_url') });
		if (img?.error) return fail(400, { addError: img.error });
		const by = voter.kind === 'person' ? { personId: voter.personId } : { guestId: voter.guestId };
		const r = addOption(poll, { ...v.values, image: img?.name ?? null }, by);
		if (r.error) return fail(400, { addError: r.error });
		return { added: v.values.title };
	},
	// "make me an account" from the end card: the guest's votes come with them
	signup: async (event) => {
		const poll = pollByToken(event.params.token);
		if (!poll) return fail(404, { error: 'This link is not valid any more.' });
		const guest = guestByToken(poll.id, event.cookies.get(cookieName(poll)));
		if (!guest) return fail(403, { error: 'Vote first, then sign up.' });
		const r = guestToPerson(poll, guest);
		if (r.error) return fail(400, { error: r.error });
		event.cookies.delete(cookieName(poll), { path: '/' });
		setSessionCookie(event, r.personId, 0);
		redirect(303, `/account/setup?next=/polls/${poll.id}`);
	}
};
