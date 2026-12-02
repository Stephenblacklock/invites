import { error, fail, redirect } from '@sveltejs/kit';
import { getClub, todayISO } from '#lib/server/db.js';
import { isValidDate } from '#lib/validate.js';
import { resolveImage } from '#lib/server/images.js';
import { MAX_OPTIONS, createPoll, getPoll, notifyNewPoll, validateOption } from '#lib/server/polls.js';

const SLOTS = 8;

function club1(params, locals) {
	const club = getClub(Number(params.id), locals.person.id);
	if (!club) error(404, 'Club not found');
	if (!club.joined) error(403, 'Join the club to start a poll in it');
	return club;
}

export function load({ params, locals }) {
	const club = club1(params, locals);
	return { club: { id: club.id, name: club.name }, slots: SLOTS, today: todayISO() };
}

export const actions = {
	default: async ({ params, locals, request }) => {
		const club = club1(params, locals);
		const fd = await request.formData();
		const title = (fd.get('title') ?? '').toString().trim().replace(/\s+/g, ' ');
		const description = (fd.get('description') ?? '').toString().trim().slice(0, 300);
		const closes = (fd.get('closes_at') ?? '').toString().trim();
		const drafts = Array.from({ length: SLOTS }, (_, i) => ({
			title: (fd.get(`title_${i}`) ?? '').toString(),
			link: (fd.get(`link_${i}`) ?? '').toString(),
			note: (fd.get(`note_${i}`) ?? '').toString(),
			image_url: (fd.get(`image_url_${i}`) ?? '').toString()
		}));
		const keep = { title, description, closes_at: closes, drafts };
		if (title.length < 2 || title.length > 80) return fail(400, { error: 'Give the poll a title (2 to 80 characters)', ...keep });
		if (closes && (!isValidDate(closes) || closes < todayISO())) return fail(400, { error: 'The closing date has to be today or later', ...keep });
		const options = [];
		for (let i = 0; i < SLOTS; i++) {
			if (!drafts[i].title.trim() && !drafts[i].link.trim()) continue;
			const v = validateOption(drafts[i]);
			if (v.error) return fail(400, { error: `Option ${i + 1}: ${v.error}`, ...keep });
			if (options.some((o) => o.title.toLowerCase() === v.values.title.toLowerCase())) return fail(400, { error: `Option ${i + 1} is a repeat`, ...keep });
			const img = await resolveImage({ file: fd.get(`image_${i}`), url: drafts[i].image_url });
			if (img?.error) return fail(400, { error: `Option ${i + 1}: ${img.error}`, ...keep });
			options.push({ ...v.values, image: img?.name ?? null });
		}
		if (options.length < 2) return fail(400, { error: 'Put at least two options in. People can add more later.', ...keep });
		if (options.length > MAX_OPTIONS) return fail(400, { error: 'Too many options', ...keep });
		const { id } = createPoll(club.id, locals.person.id, { title, description, closes_at: closes || null, options });
		notifyNewPoll(getPoll(id));
		redirect(303, `/polls/${id}?new=1`);
	}
};
