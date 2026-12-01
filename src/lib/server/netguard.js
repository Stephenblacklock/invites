// Fetching a URL a user typed in, without letting it reach our own network (SSRF).
// https only, every address the name resolves to must be public (checked at connect time, so DNS tricks don't help),
// redirects are followed by hand and re-checked, and size and time are capped.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

export function privateAddr(ip) {
	if (net.isIPv4(ip)) {
		const [a, b] = ip.split('.').map(Number);
		return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
	}
	const v = ip.toLowerCase();
	if (v === '::' || v === '::1') return true;
	const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
	if (mapped) return privateAddr(mapped[1]);
	return /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff');
}

// tests run a fake calendar server on localhost
const allowPrivate = () => process.env.CAL_ALLOW_PRIVATE === '1';

function guardedLookup(host, opts, cb) {
	dns.lookup(host, { all: true }, (err, addrs) => {
		if (err) return cb(err);
		if (!allowPrivate() && addrs.some((a) => privateAddr(a.address))) return cb(new Error('That address isn’t allowed.'));
		if (opts?.all) return cb(null, addrs);
		cb(null, addrs[0].address, addrs[0].family);
	});
}

export function normaliseUrl(raw) {
	let u;
	try {
		u = new URL(String(raw).trim().replace(/^webcal:/i, 'https:'));
	} catch {
		throw new Error('That doesn’t look like a link.');
	}
	if (u.protocol !== 'https:' && !(u.protocol === 'http:' && allowPrivate())) throw new Error('The link has to start with https:// or webcal://.');
	if (u.username || u.password) throw new Error('Links with a login in them aren’t supported.');
	return u;
}

/** GET a text document (max 5 MB, 12 s). Throws a short, user-readable Error. */
export async function safeGet(raw, hops = 3) {
	const u = normaliseUrl(raw);
	const mod = u.protocol === 'https:' ? https : http;
	return new Promise((resolve, reject) => {
		const req = mod.request(
			u,
			{ method: 'GET', lookup: guardedLookup, timeout: 12_000, headers: { 'user-agent': 'Invites/1.0', accept: 'text/calendar, text/plain, */*' } },
			(res) => {
				if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
					res.resume();
					if (hops <= 0) return reject(new Error('Too many redirects.'));
					return resolve(safeGet(new URL(res.headers.location, u).toString(), hops - 1));
				}
				if (res.statusCode !== 200) {
					res.resume();
					return reject(new Error(`The calendar answered ${res.statusCode}. Check the link is the private iCal address.`));
				}
				const chunks = [];
				let size = 0;
				res.on('data', (c) => {
					size += c.length;
					if (size > 5_000_000) {
						req.destroy(new Error('That calendar is too big.'));
						return;
					}
					chunks.push(c);
				});
				res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
				res.on('error', reject);
			}
		);
		req.on('timeout', () => req.destroy(new Error('The calendar took too long to answer.')));
		req.on('error', (e) => reject(new Error(e.message?.includes('isn’t allowed') ? e.message : /ENOTFOUND|EAI_AGAIN/.test(e.code ?? '') ? 'Couldn’t find that address.' : e.message || 'Couldn’t reach it.')));
		req.end();
	});
}
