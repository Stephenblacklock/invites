import { appOrigin, mailConfigured, sendMail } from './mail.js';
import { runPollHousekeeping } from './polls.js';
import { db, getMeta, queueReviewPrompts, setMeta, unsubToken } from './db.js';
import { fmtDate } from '../format.js';

// London wall-clock parts, so "8am" and "Sunday evening" mean what people expect all year.
function londonNow(d = new Date()) {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hour12: false })
			.formatToParts(d)
			.map((p) => [p.type, p.value])
	);
	return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) % 24, weekday: parts.weekday };
}

const footer = (p) =>
	`\n\n--\nManage or stop these emails: ${appOrigin()}/settings\nUnsubscribe in one tap: ${appOrigin()}/unsub/${unsubToken(p.id)}`;

const people = (col, last) =>
	db()
		.prepare(`SELECT id, name, email, ${last} AS last FROM person WHERE disabled = 0 AND email IS NOT NULL AND password_hash IS NOT NULL AND ${col} = 1`)
		.all();

/** Daily brief: only for people with something new in the queue. Returns how many emails went out. */
export async function runDaily({ force = false, now = new Date() } = {}) {
	const t = londonNow(now);
	if (!force && t.hour < 8) return 0;
	queueReviewPrompts(t.date);
	runPollHousekeeping(t.date);
	let sent = 0;
	for (const p of people('notify_daily', 'last_daily')) {
		if (!force && p.last === t.date) continue;
		const items = db()
			.prepare("SELECT id, kind, event_id, text FROM notification WHERE person_id = ? AND sent_at IS NULL AND created_at > datetime('now', '-3 days') ORDER BY id")
			.all(p.id);
		if (!items.length) continue;
		const lines = [...new Set(items.map((i) => `• ${i.text}`))].slice(0, 25);
		const ok = await sendMail({
			to: p.email,
			subject: items.length === 1 ? 'Invites: 1 thing happened' : `Invites: ${items.length} things happened`,
			text: `Hi ${p.name},\n\nSince yesterday:\n${lines.join('\n')}\n\nOpen Invites: ${appOrigin()}/plans${footer(p)}`
		});
		if (ok) {
			db().prepare("UPDATE notification SET sent_at = datetime('now') WHERE person_id = ? AND sent_at IS NULL").run(p.id);
			db().prepare('UPDATE person SET last_daily = ? WHERE id = ?').run(t.date, p.id);
			sent++;
		}
	}
	db().prepare("DELETE FROM notification WHERE created_at < datetime('now', '-14 days')").run();
	return sent;
}

/** Weekly digest: new events you haven't swiped on, what you've got coming up, and an optional note from the admin. */
export async function runWeekly({ force = false, now = new Date() } = {}) {
	const t = londonNow(now);
	if (!force && !(t.weekday === 'Sun' && t.hour >= 17)) return 0;
	const note = (getMeta('digest_note') ?? '').trim();
	let sent = 0;
	let considered = 0;
	for (const p of people('notify_weekly', 'last_weekly')) {
		if (!force && p.last === t.date) continue;
		considered++;
		const fresh = db()
			.prepare(
				`SELECT e.id, e.title, e.start_date, e.anytime, e.date_tbd FROM event e
				 WHERE e.created_at > datetime('now', '-7 days') AND e.created_by != ? AND COALESCE(e.end_date, e.start_date) >= ?
				   AND NOT EXISTS (SELECT 1 FROM swipe s WHERE s.event_id = e.id AND s.person_id = ?)
				   AND (e.locked = 0 OR EXISTS (SELECT 1 FROM event_reservation v WHERE v.event_id = e.id AND v.person_id = ?))
				 ORDER BY e.id DESC LIMIT 10`
			)
			.all(p.id, t.date, p.id, p.id);
		const soon = db()
			.prepare(
				`SELECT e.id, e.title, e.start_date FROM event e JOIN swipe s ON s.event_id = e.id AND s.person_id = ? AND s.decision = 'interested'
				 WHERE e.anytime = 0 AND e.start_date >= ? AND e.start_date <= date(?, '+14 days') ORDER BY e.start_date LIMIT 6`
			)
			.all(p.id, t.date, t.date);
		if (!fresh.length && !soon.length && !note) {
			db().prepare('UPDATE person SET last_weekly = ? WHERE id = ?').run(t.date, p.id);
			continue;
		}
		const when = (e) => (e.anytime ? 'any time' : e.date_tbd ? 'date TBC' : fmtDate(e.start_date, t.date));
		const parts = [`Hi ${p.name},`];
		if (note) parts.push(note);
		if (fresh.length) parts.push(`New this week:\n${fresh.map((e) => `• ${e.title} (${when(e)}) ${appOrigin()}/events/${e.id}`).join('\n')}`);
		if (soon.length) parts.push(`Coming up for you:\n${soon.map((e) => `• ${e.title} (${when(e)})`).join('\n')}`);
		parts.push(`Swipe through everything: ${appOrigin()}`);
		const ok = await sendMail({ to: p.email, subject: 'Your Invites week', text: parts.join('\n\n') + footer(p) });
		if (ok) {
			db().prepare('UPDATE person SET last_weekly = ? WHERE id = ?').run(t.date, p.id);
			sent++;
		}
	}
	// the note goes out once, with the weekly run
	if (considered && note) setMeta('digest_note', '');
	return sent;
}

let started = false;
/** Checks every 10 minutes; each person gets at most one daily brief a day and one digest a week. */
export function startScheduler() {
	if (started || !mailConfigured()) return;
	started = true;
	const tick = () => runDaily().then(() => runWeekly()).catch((e) => console.error('digest error', e.message));
	setTimeout(tick, 30_000).unref?.();
	setInterval(tick, 10 * 60 * 1000).unref?.();
}
