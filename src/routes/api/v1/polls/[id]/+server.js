import { getClub } from '#lib/server/db.js';
import { getPoll } from '#lib/server/polls.js';
import { apiError, json, shapePoll } from '#lib/server/api.js';

export function GET({ params, locals, url }) {
	const poll = getPoll(Number(params.id));
	if (!poll) return apiError(404, 'Poll not found');
	if (!getClub(poll.club_id, locals.person.id)?.joined) return apiError(403, 'The API user is not a member of that poll\'s club');
	return json({ poll: shapePoll(poll, url) });
}
