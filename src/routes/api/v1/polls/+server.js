import { getClub, listClubs } from '#lib/server/db.js';
import { resolveImage } from '#lib/server/images.js';
import { createPoll, getPoll, MAX_OPTIONS, notifyNewPoll, pollsForClub, validateOption } from '#lib/server/polls.js';
import { apiError, json, shapePoll } from '#lib/server/api.js';
import { isValidDate } from '#lib/validate.js';
import { todayISO } from '#lib/server/db.js';

function findClub(ref, personId) {
	const clubs = listClubs(personId);
	const s = String(ref ?? '').trim().toLowerCase();
	return clubs.find((c) => String(c.id) === s || c.name.toLowerCase() === s) ?? null;
}

export function GET({ url, locals }) {
	const ref = url.searchParams.get('club');
	const clubs = ref ? [findClub(ref, locals.person.id)].filter(Boolean) : listClubs(locals.person.id).filter((c) => c.joined);
	if (ref && !clubs.length) return apiError(404, 'No club with that name');
	const polls = clubs.flatMap((c) => pollsForClub(c.id).map((p) => ({ ...p, club_name: c.name })));
	return json({ count: polls.length, polls: polls.map((p) => shapePoll({ ...p, guest_token: p.guest_token }, url, { detail: false })) });
}

export async function POST({ request, locals, url }) {
	let body;
	try {
		body = await request.json();
	} catch {
		return apiError(400, 'Body must be valid JSON');
	}
	const errors = {};
	const club = findClub(body.club, locals.person.id);
	if (!club) errors.club = 'Give the name of an existing club (see list_clubs)';
	else if (!getClub(club.id, locals.person.id)?.joined) errors.club = 'The API user is not a member of that club';
	const title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ') : '';
	if (title.length < 2 || title.length > 80) errors.title = 'Title must be 2 to 80 characters';
	const description = typeof body.description === 'string' ? body.description.trim().slice(0, 300) : '';
	const closes = body.closes_at ?? null;
	if (closes != null && (typeof closes !== 'string' || !isValidDate(closes) || closes < todayISO())) errors.closes_at = 'Use a date (YYYY-MM-DD) from today onwards';
	const raw = Array.isArray(body.options) ? body.options : [];
	if (raw.length < 2 || raw.length > MAX_OPTIONS) errors.options = `Give between 2 and ${MAX_OPTIONS} options`;
	const options = [];
	if (!errors.options) {
		for (const [i, o] of raw.entries()) {
			const v = o && typeof o === 'object' ? validateOption(o) : { error: 'Each option must be an object with a title' };
			if (v.error) {
				errors.options = `Option ${i + 1}: ${v.error}`;
				break;
			}
			if (options.some((x) => x.title.toLowerCase() === v.values.title.toLowerCase())) {
				errors.options = `Option ${i + 1} is a repeat`;
				break;
			}
			const img = await resolveImage({ url: typeof o.image_url === 'string' ? o.image_url : null });
			if (img?.error) {
				errors.options = `Option ${i + 1}: ${img.error}`;
				break;
			}
			options.push({ ...v.values, image: img?.name ?? null });
		}
	}
	if (Object.keys(errors).length) return apiError(400, 'Validation failed', errors);
	const { id } = createPoll(club.id, locals.person.id, { title, description, closes_at: closes, options });
	const poll = getPoll(id);
	notifyNewPoll(poll);
	return json({ poll: shapePoll(poll, url) }, 201);
}
