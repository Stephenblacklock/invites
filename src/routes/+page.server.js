import { deckFor, getInviteToken, listPeople, todayISO } from '#lib/server/db.js';
import { pollsToVote } from '#lib/server/polls.js';
import { attachClashes } from '#lib/server/calfeed.js';
import { warm, withTravel } from '#lib/server/travel.js';

export function load({ locals, url }) {
	const events = attachClashes(locals.person.id, withTravel(locals.person.id, deckFor(locals.person.id, todayISO())));
	warm(locals.person.id, events);
	return {
		view: url.searchParams.get('view') === 'list' ? 'list' : url.searchParams.get('view') === 'cards' ? 'cards' : null,
		events,
		polls: pollsToVote(locals.person.id),
		welcome: {
			joinLink: `${url.origin}/join/${getInviteToken(locals.person.id)}`,
			friends: Math.max(0, listPeople().length - 1)
		}
	};
}
