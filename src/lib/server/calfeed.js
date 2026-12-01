// Reads a person's private iCal link for busy times, so Invites can warn about clashes.
// Only busy blocks are kept (start, end, a short title for the owner's own eyes). The link itself is stored encrypted
// and never shown again. Entries that came from our own calendar feed are ignored, so subscribing to it causes no clashes.
import ical from 'node-ical';
import { decryptText, encryptText } from './auth.js';
import { db } from './db.js';
import { normaliseUrl, safeGet } from './netguard.js';

const WINDOW_DAYS = 270;
const MAX_ROWS = 3000;
const OWN_UID = /^invites-\d+@/;
const ownHost = () => {
	try {
		return new URL(process.env.ORIGIN || '').host;
	} catch {
		return '';
	}
};
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const londonDate = (d) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const londonTime = (iso) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });

/** Busy blocks from an iCal document inside [from, to]: [{uid, summary, allDay, start, end}] (all-day: 'YYYY-MM-DD', end exclusive; timed: ISO). */
export function parseBusy(text, from, to) {
	const data = ical.sync.parseICS(text);
	const host = ownHost();
	const out = [];
	for (const ev of Object.values(data)) {
		if (ev.type !== 'VEVENT' || !ev.start) continue;
		const uid = String(ev.uid ?? '');
		if (OWN_UID.test(uid)) continue;
		if (String(ev.status ?? '').toUpperCase() === 'CANCELLED') continue;
		if (String(ev.transparency ?? '').toUpperCase() === 'TRANSPARENT') continue;
		const blob = `${ev.url ?? ''} ${typeof ev.description === 'string' ? ev.description : ev.description?.val ?? ''}`;
		if (host && blob.includes(host)) continue;
		const summary = String(typeof ev.summary === 'string' ? ev.summary : ev.summary?.val ?? '').slice(0, 60);
		const allDay = ev.datetype === 'date' || !!ev.start.dateOnly;
		const dur = ev.end ? ev.end.getTime() - ev.start.getTime() : allDay ? 86_400_000 : 0;
		const add = (start, end) => {
			const e = end ?? new Date(start.getTime() + dur);
			if (e < from || start > to) return;
			out.push(allDay
				? { uid, summary, allDay: true, start: ymd(start), end: ymd(e > start ? e : new Date(start.getTime() + 86_400_000)) }
				: { uid, summary, allDay: false, start: start.toISOString(), end: e.toISOString() });
		};
		if (ev.rrule) {
			let dates = [];
			try {
				dates = ev.rrule.between(new Date(from.getTime() - dur), to, true);
			} catch {
				dates = [];
			}
			for (const d of dates) {
				const k = d.toISOString().slice(0, 10);
				if (ev.exdate && (ev.exdate[k] || ev.exdate[d.toISOString()])) continue;
				const ov = ev.recurrences && (ev.recurrences[k] || ev.recurrences[d.toISOString()]);
				if (ov?.start) add(ov.start, ov.end);
				else add(d);
			}
		} else add(ev.start, ev.end);
	}
	return out.slice(0, MAX_ROWS);
}

function store(personId, blocks) {
	const d = db();
	d.transaction(() => {
		d.prepare('DELETE FROM cal_busy WHERE person_id = ?').run(personId);
		const ins = d.prepare('INSERT INTO cal_busy (person_id, uid, summary, all_day, start, end) VALUES (?, ?, ?, ?, ?, ?)');
		for (const b of blocks) ins.run(personId, b.uid, b.summary, b.allDay ? 1 : 0, b.start, b.end);
		d.prepare("UPDATE person SET cal_checked_at = datetime('now'), cal_error = NULL WHERE id = ?").run(personId);
	})();
	return blocks.length;
}

async function load(url) {
	const now = new Date();
	const from = new Date(now.getTime() - 86_400_000);
	const to = new Date(now.getTime() + WINDOW_DAYS * 86_400_000);
	const text = await safeGet(url);
	if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('That link isn’t a calendar. Use the private iCal (.ics) address.');
	return parseBusy(text, from, to);
}

/** Check a link, keep it (encrypted) and the busy blocks. Throws a short Error if it doesn't work. */
export async function connectCalendar(personId, raw) {
	const url = normaliseUrl(raw).toString();
	const blocks = await load(url);
	db().prepare('UPDATE person SET cal_url = ? WHERE id = ?').run(encryptText(url), personId);
	return store(personId, blocks);
}
export async function refreshCalendar(personId) {
	const row = db().prepare('SELECT cal_url FROM person WHERE id = ?').get(personId);
	const url = row?.cal_url && decryptText(row.cal_url);
	if (!url) return null;
	try {
		return store(personId, await load(url));
	} catch (e) {
		db().prepare("UPDATE person SET cal_error = ?, cal_checked_at = datetime('now') WHERE id = ?").run(String(e.message).slice(0, 160), personId);
		throw e;
	}
}
export function disconnectCalendar(personId) {
	const d = db();
	d.transaction(() => {
		d.prepare('UPDATE person SET cal_url = NULL, cal_checked_at = NULL, cal_error = NULL WHERE id = ?').run(personId);
		d.prepare('DELETE FROM cal_busy WHERE person_id = ?').run(personId);
		d.prepare('DELETE FROM cal_ignore WHERE person_id = ?').run(personId);
	})();
}
export function calendarStatus(personId) {
	const r = db().prepare('SELECT cal_url IS NOT NULL AS on_, cal_checked_at, cal_error FROM person WHERE id = ?').get(personId);
	const n = db().prepare('SELECT COUNT(*) AS n FROM cal_busy WHERE person_id = ?').get(personId).n;
	const hidden = db().prepare('SELECT COUNT(*) AS n FROM cal_ignore WHERE person_id = ?').get(personId).n;
	return { on: !!r?.on_, checked_at: r?.cal_checked_at ?? null, error: r?.cal_error ?? null, entries: n, hidden };
}
export function ignoreClash(personId, uid) {
	db().prepare('INSERT OR IGNORE INTO cal_ignore (person_id, uid) VALUES (?, ?)').run(personId, String(uid).slice(0, 300));
}
export function unhideClashes(personId) {
	db().prepare('DELETE FROM cal_ignore WHERE person_id = ?').run(personId);
}

/** Put a `clash` list on single-day events that overlap something in the person's own calendar. Mutates and returns events. */
export function attachClashes(personId, events) {
	const rows = db()
		.prepare('SELECT uid, summary, all_day, start, end FROM cal_busy WHERE person_id = ? AND uid NOT IN (SELECT uid FROM cal_ignore WHERE person_id = ?)')
		.all(personId, personId);
	if (!rows.length) return events;
	const byDay = new Map();
	const put = (day, e) => byDay.set(day, [...(byDay.get(day) ?? []), e]);
	for (const r of rows) {
		const entry = { uid: r.uid, title: r.summary || 'Busy', when: r.all_day ? 'all day' : londonTime(r.start) };
		if (r.all_day) {
			for (let d = new Date(r.start + 'T12:00:00Z'); d.toISOString().slice(0, 10) < r.end; d = new Date(d.getTime() + 86_400_000)) put(d.toISOString().slice(0, 10), entry);
		} else {
			const last = londonDate(new Date(Math.max(new Date(r.start).getTime(), new Date(r.end).getTime() - 1)));
			for (let d = new Date(londonDate(new Date(r.start)) + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= last; d = new Date(d.getTime() + 86_400_000)) put(d.toISOString().slice(0, 10), entry);
		}
	}
	for (const ev of events) {
		if (ev.end_date || ev.anytime || ev.date_tbd) continue;
		const hits = byDay.get(ev.start_date);
		if (hits?.length) ev.clash = hits.slice(0, 4);
	}
	return events;
}

let started = false;
/** Re-reads every connected calendar about every 3 hours. */
export function startCalendarSync() {
	if (started) return;
	started = true;
	const tick = async () => {
		const due = db()
			.prepare("SELECT id FROM person WHERE cal_url IS NOT NULL AND disabled = 0 AND (cal_checked_at IS NULL OR cal_checked_at < datetime('now', '-3 hours'))")
			.all();
		for (const p of due) await refreshCalendar(p.id).catch(() => {});
	};
	setTimeout(tick, 60_000).unref?.();
	setInterval(tick, 30 * 60 * 1000).unref?.();
}
