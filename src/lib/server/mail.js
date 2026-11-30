import fs from 'node:fs';

// Email goes out through Resend. Set RESEND_API_KEY and MAIL_FROM (an address on a domain verified in Resend).
// MAIL_TEST_FILE (tests only) appends each message as a JSON line instead of sending.
export const mailConfigured = () => !!(process.env.MAIL_TEST_FILE || (process.env.RESEND_API_KEY && process.env.MAIL_FROM));
export const appOrigin = () => (process.env.ORIGIN || 'http://localhost:3000').replace(/\/$/, '');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Plain-text body in, simple HTML out: blank-line separated paragraphs, bare URLs become links. */
export function htmlFromText(text) {
	const linked = esc(text).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
	return `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1c1a17;max-width:520px">${linked
		.split(/\n{2,}/)
		.map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, '<br>')}</p>`)
		.join('')}</div>`;
}

/** @returns {Promise<boolean>} true when handed to the mail service */
export async function sendMail({ to, subject, text }) {
	if (process.env.MAIL_TEST_FILE) {
		fs.appendFileSync(process.env.MAIL_TEST_FILE, JSON.stringify({ to, subject, text }) + '\n');
		return true;
	}
	if (!mailConfigured()) return false;
	try {
		const res = await fetch('https://api.resend.com/emails', {
			method: 'POST',
			headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
			body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, text, html: htmlFromText(text) })
		});
		if (!res.ok) console.error('mail failed', res.status, (await res.text()).slice(0, 200));
		return res.ok;
	} catch (e) {
		console.error('mail error', e.message);
		return false;
	}
}
