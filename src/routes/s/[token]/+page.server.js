import { fail, redirect } from '@sveltejs/kit';
import { setSessionCookie } from '#lib/server/auth.js';
import { findPersonByName, getEvent, recordShareMore, recordSharePass, redeemShare, shareView, todayISO } from '#lib/server/db.js';

/** Only what a stranger holding a share link should see: no names, no chat link, no ticket bookings. */
function preview(ev) {
	const pick = (k) => ev[k];
	const o = {};
	for (const k of ['id', 'title', 'description', 'location', 'tags', 'image', 'start_date', 'end_date', 'anytime', 'date_tbd', 'prices', 'price_min', 'price_max', 'price_estimate', 'price_tbd', 'capacity', 'going_count', 'waiting_count', 'held_count', 'min_people', 'decide_by', 'locked', 'lock_note', 'club_name']) o[k] = pick(k);
	o.interested = [];
	return o;
}

export function load({ params, url, locals }) {
	const view = shareView(params.token);
	if (!view) return { mode: 'dead' };
	// a signed-in member opening a shared link just goes to the event
	if (locals.person) redirect(303, `/events/${view.event_id}`);
	const ev = getEvent(view.event_id);
	if (!ev) return { mode: 'dead' };
	const step = url.searchParams.get('step');
	return {
		mode: ev.locked ? 'locked' : step === 'yes' ? 'signup' : step === 'join' ? 'signup' : step === 'passed' ? 'passed' : step === 'bye' ? 'bye' : 'card',
		keen: step === 'yes',
		sharer: view.sharer,
		full: view.full,
		event: preview(ev),
		today: todayISO()
	};
}

export const actions = {
	// "not for me": counted for the person who shared it, then offered a way in anyway
	pass: ({ params }) => {
		const view = shareView(params.token);
		if (!view) return fail(404, { error: 'This link has been switched off.' });
		recordSharePass(view.id);
		redirect(303, `/s/${params.token}?step=passed`);
	},
	// "are you interested in other events?" after passing: noted either way
	more: ({ params, request }) => {
		const view = shareView(params.token);
		if (!view) return fail(404, { error: 'This link has been switched off.' });
		return request.formData().then((fd) => {
			const yes = fd.get('answer') === 'yes';
			recordShareMore(view.id, yes);
			redirect(303, `/s/${params.token}?step=${yes ? 'join' : 'bye'}`);
		});
	},
	join: async (event) => {
		const view = shareView(event.params.token);
		if (!view) return fail(404, { error: 'This link has been switched off.' });
		const fd = await event.request.formData();
		const keen = fd.get('keen') === '1';
		const name = (fd.get('name') ?? '').toString().trim().replace(/\s+/g, ' ');
		if (!name) return fail(400, { error: 'Type your name first.', name });
		if (name.length > 30) return fail(400, { error: 'Keep it under 30 characters.', name });
		if (findPersonByName(name)) return fail(400, { error: 'Someone already has that name. Add a surname or initial.', name });
		const ev = getEvent(view.event_id);
		if (!ev || ev.locked) return fail(409, { error: 'This event is no longer open.', name });
		let id;
		try {
			id = redeemShare(view, name, keen);
		} catch {
			return fail(409, { error: `This link is full. Ask ${view.sharer ?? 'whoever sent it'} for a new one.`, name });
		}
		setSessionCookie(event, id, 0);
		redirect(303, `/account/setup?next=/events/${view.event_id}`);
	}
};
