import { mimeFor, readImage, validName } from '#lib/server/images.js';
import { pollByToken, pollHasImage } from '#lib/server/polls.js';

/** Option pictures for people holding the poll link (guests have no session, so /img is not open to them). */
export function GET({ params }) {
	const poll = pollByToken(params.token);
	if (!poll || !validName(params.name) || !pollHasImage(poll.id, params.name)) return new Response('Not found', { status: 404 });
	const buf = readImage(params.name);
	if (!buf) return new Response('Not found', { status: 404 });
	return new Response(buf, {
		headers: {
			'Content-Type': mimeFor(params.name),
			'Content-Length': String(buf.length),
			'Cache-Control': 'private, max-age=86400',
			'Content-Security-Policy': "default-src 'none'; sandbox",
			'X-Content-Type-Options': 'nosniff'
		}
	});
}
