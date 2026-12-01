import { eventsByDecision, todayISO } from '#lib/server/db.js';
import { attachClashes } from '#lib/server/calfeed.js';
import { warm, withTravel } from '#lib/server/travel.js';

export function load({ locals }) {
	const today = todayISO();
	const all = eventsByDecision(locals.person.id, 'interested');
	const upcoming = attachClashes(
		locals.person.id,
		withTravel(
			locals.person.id,
			all.filter((e) => (e.end_date || e.start_date) >= today)
		)
	);
	warm(locals.person.id, upcoming);
	const past = all
		.filter((e) => (e.end_date || e.start_date) < today)
		.reverse()
		.slice(0, 10);
	return { upcoming, past };
}
