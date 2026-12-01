import crypto from 'node:crypto';
import { getMeta, setMeta } from './db.js';

export const COOKIE = 'invites_session';
export const COOKIE_MAX_AGE = 60 * 60 * 24 * 180; // 180 days

const MIN_PASSWORD_LENGTH = 8;

const password = () => process.env.INVITES_PASSWORD ?? '';

/** The app refuses to serve anything (fails closed) until a usable password is set. */
export const passwordConfigured = () => password().length >= MIN_PASSWORD_LENGTH;

let _key;
/**
 * HMAC key = random secret (env or persisted in the DB) mixed with the password, so
 * changing INVITES_PASSWORD invalidates every existing session.
 */
function key() {
	if (_key) return _key;
	let secret = process.env.SESSION_SECRET || getMeta('session_secret');
	if (!secret) {
		secret = crypto.randomBytes(32).toString('hex');
		setMeta('session_secret', secret);
	}
	_key = crypto.createHash('sha256').update(`${secret}|${password()}`).digest();
	return _key;
}

const sign = (data) => crypto.createHmac('sha256', key()).update(data).digest('base64url');

/**
 * pid = person id, or 0 when the password has been entered but no name chosen yet.
 * epoch = the person's sess_epoch when the cookie was made; bumping it signs that person out everywhere.
 */
export function makeSession(pid, epoch = 0) {
	const exp = Math.floor(Date.now() / 1000) + COOKIE_MAX_AGE;
	const body = `${pid}.${exp}.${epoch}`;
	return `${body}.${sign(body)}`;
}

export function readSession(token) {
	if (!token) return null;
	const parts = token.split('.');
	// older cookies had no epoch (pid.exp.sig) and count as epoch 0
	if (parts.length !== 3 && parts.length !== 4) return null;
	const sig = parts[parts.length - 1];
	const [pid, exp] = parts;
	const epoch = parts.length === 4 ? Number(parts[2]) : 0;
	if (!Number.isInteger(epoch) || epoch < 0) return null;
	const expected = sign(parts.slice(0, -1).join('.'));
	const a = Buffer.from(sig);
	const b = Buffer.from(expected);
	if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
	if (!Number.isInteger(+exp) || +exp < Date.now() / 1000) return null;
	const id = Number(pid);
	if (!Number.isInteger(id) || id < 0) return null;
	return { pid: id || null, epoch };
}

// ------------------------------------------------------------ personal passwords (scrypt)
export const MIN_USER_PASSWORD = 8;
export function hashPassword(pw) {
	const salt = crypto.randomBytes(16);
	const hash = crypto.scryptSync(String(pw), salt, 64);
	return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
const DUMMY = hashPassword('not-a-real-password');
/** Checks against a dummy hash when there is none, so an unknown name takes as long as a wrong password. */
export function verifyPassword(pw, stored) {
	const [alg, s, h] = String(stored || DUMMY).split('$');
	if (alg !== 'scrypt' || !s || !h) return false;
	const want = Buffer.from(h, 'base64');
	const got = crypto.scryptSync(String(pw ?? ''), Buffer.from(s, 'base64'), want.length);
	return crypto.timingSafeEqual(got, want) && !!stored;
}

// ------------------------------------------------------------ rate limiting
// In-memory is fine: one container, and a restart only resets the counters.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 5;
const MAX_GLOBAL = 40; // backstop in case the client IP header is spoofed
const failures = new Map();
let global = { count: 0, resetAt: 0 };

function bucket(map, k) {
	const now = Date.now();
	let b = map.get(k);
	if (!b || b.resetAt < now) {
		b = { count: 0, resetAt: now + WINDOW_MS };
		map.set(k, b);
	}
	return b;
}

export function loginBlocked(ip) {
	const now = Date.now();
	if (global.resetAt < now) global = { count: 0, resetAt: now + WINDOW_MS };
	if (global.count >= MAX_GLOBAL) return true;
	return bucket(failures, ip).count >= MAX_PER_IP;
}

export function recordLoginFailure(ip) {
	bucket(failures, ip).count++;
	global.count++;
	if (failures.size > 1000) {
		const now = Date.now();
		for (const [k, v] of failures) if (v.resetAt < now) failures.delete(k);
	}
}

export function clearLoginFailures(ip) {
	failures.delete(ip);
}

export function clientIp(event) {
	const h = event.request.headers;
	const ip =
		h.get('cf-connecting-ip') || h.get('x-forwarded-for')?.split(',')[0].trim() || safeAddress(event);
	return ip || 'unknown';
}

function safeAddress(event) {
	try {
		return event.getClientAddress();
	} catch {
		return '';
	}
}

export function setSessionCookie(event, pid, epoch = 0) {
	event.cookies.set(COOKIE, makeSession(pid, epoch), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: event.url.protocol === 'https:',
		maxAge: COOKIE_MAX_AGE
	});
}

export function clearSessionCookie(event) {
	event.cookies.delete(COOKIE, { path: '/' });
}

// ------------------------------------------------------------ small secrets at rest (AES-256-GCM, key from the same server secret)
export function encryptText(text) {
	const iv = crypto.randomBytes(12);
	const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
	const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
	return `v1.${iv.toString('base64url')}.${enc.toString('base64url')}.${c.getAuthTag().toString('base64url')}`;
}
/** null if it can't be read (tampered, or the server secret changed). */
export function decryptText(stored) {
	try {
		const [v, iv, enc, tag] = String(stored).split('.');
		if (v !== 'v1') return null;
		const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
		d.setAuthTag(Buffer.from(tag, 'base64url'));
		return Buffer.concat([d.update(Buffer.from(enc, 'base64url')), d.final()]).toString('utf8');
	} catch {
		return null;
	}
}
