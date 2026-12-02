import { error, fail, redirect } from '@sveltejs/kit';
import { getClub, todayISO } from '#lib/server/db.js';
import { isValidDate } from '#lib/validate.js';
import { resolveImage } from '#lib/server/images.js';
import {
	addOption,
	closePoll,
	deletePoll,
	getPoll,
	guestsFor,
	isOpen,
	optionToEvent,
	pollResults,
	regenerateToken,
	removeGuest,
	removeOption,
	reopenPoll,
	setGuestsOn,
	suggestionsLeft,
	unvotedCount,
	validateOption
} from '#lib/server/polls.js';

const origin = (url) => (process.env.ORIGIN || url.origin).replace(/\/$/, '');

function open1(params, locals) {
	const poll = getPoll(Number(params.id));
	if (!poll) error(404, 'Poll not found');
	const club = getClub(poll.club_id, locals.person.id);
	const manage = poll.created_by === locals.person.id || !!locals.person.is_admin;
	return { poll, club, manage, member: !!club?.joined };
}

export function load({ params, locals, url }) {
	const { poll, club, manage, member } = open1(params, locals);
	const base = { poll: { id: poll.id, title: poll.title, description: poll.description, club_id: poll.club_id, club_name: poll.club_name }, member };
	if (!member) return { ...base, gated: true };
	const results = pollResults(poll.id);
	return {
		...base,
		gated: false,
		manage,
		open: isOpen(poll),
		closed: !!poll.closed,
		closes_at: poll.closes_at,
		guests_on: !!poll.guests_on,
		link: `${origin(url)}/p/${poll.guest_token}`,
		results,
		unvoted: unvotedCount(poll.id, locals.person.id),
		guests: manage ? guestsFor(poll.id) : [],
		suggestionsLeft: suggestionsLeft(poll, { personId: locals.person.id }),
		isNew: url.searchParams.get('new') === '1',
		today: todayISO()
	};
}

export const actions = {
	makeEvent: async ({ params, locals, request }) => {
		const { member } = open1(params, locals);
		if (!member) error(403, 'Join the club first');
		const fd = await request.formData();
		const optionId = Number(fd.get('option_id'));
		const poll = getPoll(Number(params.id));
		const results = pollResults(poll.id);
		if (!results.some((o) => o.id === optionId)) return fail(404, { error: 'Option not found' });
		const r = optionToEvent(optionId, locals.person.id);
		if (r.error && r.eventId) redirect(303, `/events/${r.eventId}`);
		if (r.error) return fail(400, { error: r.error });
		redirect(303, `/events/${r.eventId}/edit`);
	},
	addOption: async ({ params, locals, request }) => {
		const { poll, member } = open1(params, locals);
		if (!member) error(403, 'Join the club first');
		const fd = await request.formData();
		const v = validateOption({ title: fd.get('title'), note: fd.get('note'), link: fd.get('link') });
		if (v.error) return fail(400, { addError: v.error });
		const img = await resolveImage({ file: fd.get('image'), url: fd.get('image_url') });
		if (img?.error) return fail(400, { addError: img.error });
		const r = addOption(poll, { ...v.values, image: img?.name ?? null }, { personId: locals.person.id });
		if (r.error) return fail(400, { addError: r.error });
		return { added: v.values.title };
	},
	removeOption: async ({ params, locals, request }) => {
		const { poll, manage } = open1(params, locals);
		if (!manage) error(403, 'Only the poll maker can do that');
		const fd = await request.formData();
		const id = Number(fd.get('option_id'));
		if (pollResults(poll.id).some((o) => o.id === id && !o.event_id)) removeOption(id);
	},
	close: ({ params, locals }) => {
		const { poll, manage } = open1(params, locals);
		if (!manage) error(403, 'Only the poll maker can do that');
		closePoll(poll.id);
	},
	reopen: async ({ params, locals, request }) => {
		const { poll, manage } = open1(params, locals);
		if (!manage) error(403, 'Only the poll maker can do that');
		const fd = await request.formData();
		const closes = (fd.get('closes_at') ?? '').toString().trim();
		if (closes && (!isValidDate(closes) || closes < todayISO())) return fail(400, { manageError: 'The closing date has to be today or later' });
		reopenPoll(poll.id, closes || null);
	},
	guests: async ({ params, locals, request }) => {
		const { poll, manage } = open1(params, locals);
		if (!manage) error(403, 'Only the poll maker can do that');
		const fd = await request.formData();
		const act = fd.get('act');
		if (act === 'on') setGuestsOn(poll.id, true);
		else if (act === 'off') setGuestsOn(poll.id, false);
		else if (act === 'new') regenerateToken(poll.id);
		else if (act === 'remove') removeGuest(poll.id, Number(fd.get('guest_id')));
	},
	delete: ({ params, locals }) => {
		const { poll, manage } = open1(params, locals);
		if (!manage) error(403, 'Only the poll maker can do that');
		deletePoll(poll.id);
		redirect(303, `/clubs/${poll.club_id}`);
	}
};
