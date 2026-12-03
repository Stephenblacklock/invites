import crypto from 'node:crypto';
import { createEvent, db, joinClub, markInviteUsed, createPerson, setImage, todayISO } from './db.js';
import { readImage, removeImage, saveBuffer } from './images.js';
import { ANYTIME } from '../validate.js';

export const MAX_OPTIONS = 40;
export const MAX_SUGGESTIONS = 3; // per member or guest who isn't the poll's creator
export const MAX_GUESTS = 30;
export const MAX_SIGNUPS = 10;
export const GUEST_KEEP_DAYS = 30;

const clean = (v, n) => (v ?? '').toString().trim().replace(/\s+/g, ' ').slice(0, n);

export function cleanLink(raw) {
	const s = (raw ?? '').toString().trim();
	if (!s) return null;
	try {
		const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
		if (!['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.')) return false;
		return u.toString().slice(0, 500);
	} catch {
		return false;
	}
}

/** Title, optional note and link; image is handled by the caller. Returns { values } or { error }. */
export function validateOption(raw) {
	const title = clean(raw.title, 80);
	if (title.length < 2) return { error: 'Give the option a name (at least 2 characters)' };
	const note = (raw.note ?? '').toString().trim().slice(0, 300);
	const link = cleanLink(raw.link);
	if (link === false) return { error: 'That link does not look right' };
	return { values: { title, note, link } };
}

// ---------------------------------------------------------------- polls
export function createPoll(clubId, personId, { title, description = '', closes_at = null, options = [] }) {
	const d = db();
	return d.transaction(() => {
		const token = crypto.randomBytes(18).toString('base64url');
		const id = Number(
			d
				.prepare('INSERT INTO poll (club_id, title, description, created_by, closes_at, guest_token) VALUES (?, ?, ?, ?, ?, ?)')
				.run(clubId, title, description, personId, closes_at || null, token).lastInsertRowid
		);
		const ids = options.map((o, i) => addOptionRow(id, o, { personId }, i));
		return { id, optionIds: ids };
	})();
}

function addOptionRow(pollId, o, by, position) {
	const info = db()
		.prepare('INSERT INTO poll_option (poll_id, title, note, link, image, added_by, added_by_guest, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
		.run(pollId, o.title, o.note ?? '', o.link ?? null, o.image ?? null, by.personId ?? null, by.guestId ?? null, position);
	return Number(info.lastInsertRowid);
}

export const getPoll = (id) => db().prepare('SELECT poll.*, club.name AS club_name FROM poll JOIN club ON club.id = poll.club_id WHERE poll.id = ?').get(id) ?? null;
export const pollByToken = (token) =>
	typeof token === 'string' && token.length >= 10
		? db().prepare('SELECT poll.*, club.name AS club_name FROM poll JOIN club ON club.id = poll.club_id WHERE guest_token = ?').get(token) ?? null
		: null;

export const isOpen = (poll, today = todayISO()) => !poll.closed && !(poll.closes_at && poll.closes_at < today);

export function pollsForClub(clubId, personId = null) {
	const rows = db()
		.prepare(
			`SELECT p.*, (SELECT COUNT(*) FROM poll_option o WHERE o.poll_id = p.id) AS options
			 FROM poll p WHERE p.club_id = ? ORDER BY p.closed ASC, p.id DESC`
		)
		.all(clubId);
	const today = todayISO();
	return rows.map((p) => ({
		...p,
		open: isOpen(p, today),
		unvoted: personId ? unvotedCount(p.id, personId) : 0
	}));
}

/** Open polls in clubs this person belongs to that still have options they haven't answered. */
export function pollsToVote(personId) {
	const today = todayISO();
	return db()
		.prepare(
			`SELECT p.id, p.title, club.name AS club_name FROM poll p JOIN club ON club.id = p.club_id
			 JOIN club_member m ON m.club_id = p.club_id AND m.person_id = ?
			 WHERE p.closed = 0 AND (p.closes_at IS NULL OR p.closes_at >= ?) ORDER BY p.id DESC`
		)
		.all(personId, today)
		.filter((p) => unvotedCount(p.id, personId) > 0);
}

export function unvotedCount(pollId, personId) {
	return db()
		.prepare(
			`SELECT COUNT(*) AS n FROM poll_option o WHERE o.poll_id = ?
			 AND NOT EXISTS (SELECT 1 FROM poll_vote v WHERE v.option_id = o.id AND v.person_id = ?)`
		)
		.get(pollId, personId).n;
}

// ---------------------------------------------------------------- options and votes
/** Options with their named votes, ranked: most yes votes first, "very keen" votes break ties, equal scores share a rank. */
export function pollResults(pollId) {
	const d = db();
	const opts = d
		.prepare(
			`SELECT o.*, COALESCE(p.name, g.name) AS added_by_name FROM poll_option o
			 LEFT JOIN person p ON p.id = o.added_by LEFT JOIN poll_guest g ON g.id = o.added_by_guest
			 WHERE o.poll_id = ? ORDER BY o.position, o.id`
		)
		.all(pollId);
	const votes = d
		.prepare(
			`SELECT v.option_id, v.vote, v.person_id, v.guest_id, COALESCE(p.name, g.name) AS name
			 FROM poll_vote v JOIN poll_option o ON o.id = v.option_id
			 LEFT JOIN person p ON p.id = v.person_id LEFT JOIN poll_guest g ON g.id = v.guest_id
			 WHERE o.poll_id = ? ORDER BY v.id`
		)
		.all(pollId);
	const by = new Map(opts.map((o) => [o.id, { ...o, yes: [], love: [], no: [] }]));
	for (const v of votes) {
		const o = by.get(v.option_id);
		const who = { name: v.name, guest: v.guest_id != null };
		if (v.vote >= 1) o.yes.push(who);
		else o.no.push(who);
		if (v.vote === 3) o.love.push(who);
	}
	const list = [...by.values()].map((o) => ({ ...o, yesCount: o.yes.length, loveCount: o.love.length, noCount: o.no.length }));
	list.sort((a, b) => b.yesCount - a.yesCount || b.loveCount - a.loveCount || a.position - b.position || a.id - b.id);
	let rank = 0;
	list.forEach((o, i) => {
		const prev = list[i - 1];
		if (!prev || prev.yesCount !== o.yesCount || prev.loveCount !== o.loveCount) rank = i + 1;
		o.rank = rank;
		o.tied = (prev && prev.rank === rank) || (list[i + 1] && list[i + 1].yesCount === o.yesCount && list[i + 1].loveCount === o.loveCount);
	});
	return list;
}

/** Options this voter has not answered yet, in poll order. */
export function pendingOptions(pollId, voter) {
	const col = voter.personId != null ? 'person_id' : 'guest_id';
	const id = voter.personId ?? voter.guestId;
	return db()
		.prepare(
			`SELECT o.id, o.title, o.note, o.link, o.image, COALESCE(p.name, g.name) AS added_by_name FROM poll_option o
			 LEFT JOIN person p ON p.id = o.added_by LEFT JOIN poll_guest g ON g.id = o.added_by_guest
			 WHERE o.poll_id = ? AND NOT EXISTS (SELECT 1 FROM poll_vote v WHERE v.option_id = o.id AND v.${col} = ?)
			 ORDER BY o.position, o.id`
		)
		.all(pollId, id);
}
export function answeredCount(pollId, voter) {
	const col = voter.personId != null ? 'person_id' : 'guest_id';
	const id = voter.personId ?? voter.guestId;
	return db()
		.prepare(`SELECT COUNT(*) AS n FROM poll_vote v JOIN poll_option o ON o.id = v.option_id WHERE o.poll_id = ? AND v.${col} = ?`)
		.get(pollId, id).n;
}
export function totalOptions(pollId) {
	return db().prepare('SELECT COUNT(*) AS n FROM poll_option WHERE poll_id = ?').get(pollId).n;
}

/** vote: 0 no, 1-3 keen (3 = very keen, 2 is the default); null clears. Returns false when the option is not in this poll or the poll is closed. */
export function castVote(poll, optionId, voter, vote) {
	const d = db();
	const opt = d.prepare('SELECT id FROM poll_option WHERE id = ? AND poll_id = ?').get(optionId, poll.id);
	if (!opt || !isOpen(poll)) return false;
	const col = voter.personId != null ? 'person_id' : 'guest_id';
	const id = voter.personId ?? voter.guestId;
	if (vote === null) {
		d.prepare(`DELETE FROM poll_vote WHERE option_id = ? AND ${col} = ?`).run(optionId, id);
		return true;
	}
	if (![0, 1, 2, 3].includes(vote)) return false;
	const existing = d.prepare(`SELECT id FROM poll_vote WHERE option_id = ? AND ${col} = ?`).get(optionId, id);
	if (existing) d.prepare('UPDATE poll_vote SET vote = ? WHERE id = ?').run(vote, existing.id);
	else d.prepare(`INSERT INTO poll_vote (option_id, ${col}, vote) VALUES (?, ?, ?)`).run(optionId, id, vote);
	return true;
}

/** How many more options this person or guest may put forward (null = no limit, for the poll's creator). */
export function suggestionsLeft(poll, by) {
	if (by.personId != null && by.personId === poll.created_by) return null;
	const col = by.personId != null ? 'added_by' : 'added_by_guest';
	const mine = db().prepare(`SELECT COUNT(*) AS n FROM poll_option WHERE poll_id = ? AND ${col} = ?`).get(poll.id, by.personId ?? by.guestId).n;
	return Math.max(0, MAX_SUGGESTIONS - mine);
}

/** Add an option. Returns { id } or { error }. Everyone but the poll's creator gets a few suggestions. */
export function addOption(poll, values, by) {
	const d = db();
	if (!isOpen(poll)) return { error: 'This poll has closed' };
	if (totalOptions(poll.id) >= MAX_OPTIONS) return { error: `A poll can have ${MAX_OPTIONS} options at most` };
	if (suggestionsLeft(poll, by) === 0) return { error: `You can add ${MAX_SUGGESTIONS} options to a poll` };
	const dup = d.prepare('SELECT id FROM poll_option WHERE poll_id = ? AND title = ? COLLATE NOCASE').get(poll.id, values.title);
	if (dup) return { error: 'That option is already in the poll' };
	const pos = d.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS n FROM poll_option WHERE poll_id = ?').get(poll.id).n;
	const id = addOptionRow(poll.id, values, by, pos);
	// putting something forward counts as being keen on it
	castVote(poll, id, by, 2);
	return { id };
}

export function removeOption(optionId) {
	const d = db();
	const o = d.prepare('SELECT image, event_id FROM poll_option WHERE id = ?').get(optionId);
	if (!o) return;
	d.prepare('DELETE FROM poll_option WHERE id = ?').run(optionId);
	if (o.image && !d.prepare('SELECT 1 FROM event WHERE image = ?').get(o.image) && !d.prepare('SELECT 1 FROM poll_option WHERE image = ?').get(o.image)) removeImage(o.image);
}

/** Does this poll's option image belong to the poll? Used by the public image route. */
export const pollHasImage = (pollId, name) => !!db().prepare('SELECT 1 FROM poll_option WHERE poll_id = ? AND image = ?').get(pollId, name);

// ---------------------------------------------------------------- guests
/** Make a guest for a poll. Returns { guest } (with token) or { error }. */
export function createGuest(poll, rawName) {
	const name = clean(rawName, 30);
	if (!name) return { error: 'Type your name first' };
	if (!poll.guests_on) return { error: 'Guest voting is switched off for this poll' };
	if (!isOpen(poll)) return { error: 'This poll has closed' };
	if (findPersonByNameNoCase(name)) return { error: 'That name belongs to someone in the club. Add a surname or initial.' };
	const d = db();
	if (d.prepare('SELECT COUNT(*) AS n FROM poll_guest WHERE poll_id = ?').get(poll.id).n >= MAX_GUESTS) return { error: 'This poll has had all the guests it can take' };
	if (d.prepare('SELECT 1 FROM poll_guest WHERE poll_id = ? AND name = ?').get(poll.id, name)) return { error: 'Someone has already voted with that name. Add a surname or initial.' };
	const token = crypto.randomBytes(18).toString('base64url');
	const id = Number(d.prepare('INSERT INTO poll_guest (poll_id, name, token) VALUES (?, ?, ?)').run(poll.id, name, token).lastInsertRowid);
	return { guest: { id, name, token, poll_id: poll.id, person_id: null } };
}
const findPersonByNameNoCase = (name) => db().prepare('SELECT id FROM person WHERE name = ? COLLATE NOCASE').get(name);

export const guestByToken = (pollId, token) =>
	typeof token === 'string' && token ? db().prepare('SELECT * FROM poll_guest WHERE poll_id = ? AND token = ?').get(pollId, token) ?? null : null;
export const guestsFor = (pollId) =>
	db().prepare('SELECT g.id, g.name, g.person_id, (SELECT COUNT(*) FROM poll_vote v WHERE v.guest_id = g.id) AS votes FROM poll_guest g WHERE g.poll_id = ? ORDER BY g.id').all(pollId);
export const removeGuest = (pollId, guestId) => db().prepare('DELETE FROM poll_guest WHERE id = ? AND poll_id = ?').run(guestId, pollId);

/** Turn a guest into an account: their votes and suggestions move over and they join the club. Returns the new person id or { error }. */
export function guestToPerson(poll, guest) {
	const d = db();
	if (guest.person_id) return { error: 'This guest already has an account' };
	if (poll.signups >= MAX_SIGNUPS) return { error: 'This poll link has had all the sign-ups it can take. Ask for an invite.' };
	if (findPersonByNameNoCase(guest.name)) return { error: 'Someone in the club now has that name. Ask for an invite instead.' };
	return d.transaction(() => {
		const personId = createPerson(guest.name);
		markInviteUsed(personId);
		d.prepare('UPDATE poll_vote SET person_id = ?, guest_id = NULL WHERE guest_id = ?').run(personId, guest.id);
		d.prepare('UPDATE poll_option SET added_by = ?, added_by_guest = NULL WHERE added_by_guest = ?').run(personId, guest.id);
		d.prepare('UPDATE poll_guest SET person_id = ? WHERE id = ?').run(personId, guest.id);
		d.prepare('UPDATE poll SET signups = signups + 1 WHERE id = ?').run(poll.id);
		joinClub(poll.club_id, personId);
		return { personId };
	})();
}

export function setGuestsOn(pollId, on) {
	db().prepare('UPDATE poll SET guests_on = ? WHERE id = ?').run(on ? 1 : 0, pollId);
}
export function regenerateToken(pollId) {
	const token = crypto.randomBytes(18).toString('base64url');
	db().prepare('UPDATE poll SET guest_token = ? WHERE id = ?').run(token, pollId);
	return token;
}

// ---------------------------------------------------------------- notifications
function pollNotify(personId, kind, pollId, eventId, text) {
	db().prepare('INSERT INTO notification (person_id, kind, event_id, poll_id, text) VALUES (?, ?, ?, ?, ?)').run(personId, kind, eventId, pollId, text);
}
const clubMembers = (clubId) => db().prepare('SELECT person_id FROM club_member WHERE club_id = ?').all(clubId).map((r) => r.person_id);

/** Tell the club a poll has started (everyone but whoever made it). */
export function notifyNewPoll(poll) {
	const who = poll.created_by ? db().prepare('SELECT name FROM person WHERE id = ?').get(poll.created_by)?.name : null;
	for (const id of clubMembers(poll.club_id))
		if (id !== poll.created_by) pollNotify(id, 'poll', poll.id, null, `${who ?? 'Someone'} started a poll in ${poll.club_name}: ${poll.title}`);
}

/** The winner, or the joint winners, among options with at least one yes. */
export function winners(pollId) {
	const r = pollResults(pollId).filter((o) => o.yesCount > 0);
	return r.length ? r.filter((o) => o.rank === 1) : [];
}

function announceWinner(poll) {
	const w = winners(poll.id);
	const text = w.length
		? `${poll.title} is closed. ${w.length === 1 ? `Top pick: ${w[0].title}` : `Tied at the top: ${w.map((o) => o.title).join(', ')}`}`
		: `${poll.title} is closed with no clear favourite`;
	for (const id of clubMembers(poll.club_id)) pollNotify(id, 'poll_winner', poll.id, null, text);
}

export function closePoll(pollId) {
	const poll = getPoll(pollId);
	if (!poll || poll.closed) return false;
	db().prepare(`UPDATE poll SET closed = 1, closed_at = datetime('now') WHERE id = ?`).run(pollId);
	announceWinner(poll);
	return true;
}
export function reopenPoll(pollId, closesAt = null) {
	db().prepare('UPDATE poll SET closed = 0, closed_at = NULL, closes_at = ? WHERE id = ?').run(closesAt || null, pollId);
}
export function deletePoll(pollId) {
	const imgs = db().prepare('SELECT DISTINCT image FROM poll_option WHERE poll_id = ? AND image IS NOT NULL').all(pollId).map((r) => r.image);
	db().prepare('DELETE FROM poll WHERE id = ?').run(pollId);
	for (const name of imgs) if (!db().prepare('SELECT 1 FROM event WHERE image = ?').get(name) && !db().prepare('SELECT 1 FROM poll_option WHERE image = ?').get(name)) removeImage(name);
}

/** Daily: close polls past their deadline (telling the club the winner) and drop guests 30 days after a poll closed. */
export function runPollHousekeeping(today = todayISO()) {
	const d = db();
	const due = d.prepare('SELECT id FROM poll WHERE closed = 0 AND closes_at IS NOT NULL AND closes_at < ?').all(today);
	for (const p of due) closePoll(p.id);
	const purged = d
		.prepare(
			`DELETE FROM poll_guest WHERE person_id IS NULL AND poll_id IN
			 (SELECT id FROM poll WHERE closed = 1 AND closed_at <= datetime('now', '-${GUEST_KEEP_DAYS} days'))`
		)
		.run().changes;
	return { closed: due.length, purged };
}

// ---------------------------------------------------------------- option -> event
/** Make an event from an option: no date yet, in the poll's club, with the option's note, link and picture. */
export function optionToEvent(optionId, personId) {
	const d = db();
	const o = d.prepare('SELECT o.*, p.club_id FROM poll_option o JOIN poll p ON p.id = o.poll_id WHERE o.id = ?').get(optionId);
	if (!o) return { error: 'Option not found' };
	if (o.event_id) return { error: 'This option has already been made into an event', eventId: o.event_id };
	const poll = getPoll(o.poll_id);
	return d.transaction(() => {
		const eventId = createEvent(
			{
				title: o.title,
				description: o.note,
				location: '',
				tags: [],
				start_date: ANYTIME,
				end_date: null,
				chat_link: null,
				decide_by: null,
				media_link: o.link,
				price_estimate: 0,
				prices: [],
				club_id: o.club_id,
				price_tbd: 0,
				date_tbd: 0,
				anytime: 1
			},
			personId
		);
		// the picture is copied so deleting the poll or the event never breaks the other
		if (o.image) {
			const buf = readImage(o.image);
			const copy = buf ? saveBuffer(buf) : null;
			if (copy?.name) setImage(eventId, copy.name);
		}
		d.prepare('UPDATE poll_option SET event_id = ? WHERE id = ?').run(eventId, optionId);
		// everyone who said yes, with an account, hears about it (and is marked keen)
		const yes = d.prepare('SELECT person_id FROM poll_vote WHERE option_id = ? AND vote >= 1 AND person_id IS NOT NULL').all(optionId);
		for (const { person_id } of yes) {
			if (person_id === personId) continue;
			pollNotify(person_id, 'poll_event', poll.id, eventId, `${o.title} from the ${poll.title} poll is now an event. Swipe on it.`);
		}
		return { eventId };
	})();
}

