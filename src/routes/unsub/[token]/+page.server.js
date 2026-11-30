import { fail } from '@sveltejs/kit';
import { personByUnsubToken, setNotifyPrefs } from '#lib/server/db.js';

export function load({ params }) {
	const p = personByUnsubToken(params.token);
	return p ? { name: p.name, daily: !!p.notify_daily, weekly: !!p.notify_weekly } : { name: null };
}

export const actions = {
	default: async ({ params, request }) => {
		const p = personByUnsubToken(params.token);
		if (!p) return fail(404, { error: 'That link isn’t valid any more.' });
		const which = ((await request.formData()).get('which') ?? 'all').toString();
		setNotifyPrefs(p.id, which === 'daily' ? false : p.notify_daily, which === 'weekly' ? false : p.notify_weekly);
		if (which === 'all') setNotifyPrefs(p.id, false, false);
		return { done: which };
	}
};
