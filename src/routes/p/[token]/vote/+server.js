import { json } from '@sveltejs/kit';
import { castVote, guestByToken, pollByToken } from '#lib/server/polls.js';
import { limiter } from '#lib/server/limit.js';

const ok = limiter(240, 60_000);

export async function POST(event) {
	const poll = pollByToken(event.params.token);
	if (!poll) return json({ error: 'This link is not valid any more.' }, { status: 404 });
	let voter = null;
	if (event.locals.person) voter = { personId: event.locals.person.id };
	else {
		const g = guestByToken(poll.id, event.cookies.get(`pg_${poll.id}`));
		if (g && !g.person_id) voter = { guestId: g.id };
	}
	if (!voter) return json({ error: 'Say who you are first.' }, { status: 403 });
	if (!ok(event.getClientAddress())) return json({ error: 'Slow down a little.' }, { status: 429 });
	let body;
	try {
		body = await event.request.json();
	} catch {
		return json({ error: 'Bad request' }, { status: 400 });
	}
	const vote = body.vote === null ? null : Number.isInteger(body.vote) ? body.vote : undefined;
	if (vote === undefined || !Number.isInteger(body.option_id)) return json({ error: 'Bad request' }, { status: 400 });
	if (!castVote(poll, body.option_id, voter, vote)) return json({ error: 'That option is not open for votes.' }, { status: 409 });
	return json({ ok: true });
}
