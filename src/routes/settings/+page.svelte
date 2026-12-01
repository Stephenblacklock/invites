<script>
	import { enhance } from '$app/forms';
	let { data, form } = $props();
	const msg = (w) => (form?.where === w ? form : null);
	let copied = $state(false);
	async function copyFeed() {
		try {
			await navigator.clipboard.writeText(data.feed);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			/* the link is also shown, so it can be copied by hand */
		}
	}
</script>

<svelte:head><title>Invites · Settings</title></svelte:head>

<h1>Settings</h1>

<section class="panel">
	<h2>You</h2>
	<form method="POST" action="?/name" use:enhance={() => async ({ update }) => update({ reset: false })} class="stack-form">
		<label><span>Name (also your username)</span><input name="name" maxlength="30" value={data.profile.name} required /></label>
		{#if msg('name')?.error}<p class="error" role="alert">{msg('name').error}</p>{:else if msg('name')?.ok}<p class="hint" role="status">{msg('name').ok}</p>{/if}
		<button class="btn">Save name</button>
	</form>
	<form method="POST" action="?/email" use:enhance={() => async ({ update }) => update({ reset: false })} class="stack-form">
		<label><span>Email <small class="muted">(optional)</small></span><input type="email" name="email" autocomplete="email" value={data.profile.email} /></label>
		{#if msg('email')?.error}<p class="error" role="alert">{msg('email').error}</p>{:else if msg('email')?.ok}<p class="hint" role="status">{msg('email').ok}</p>{/if}
		<button class="btn">Save email</button>
	</form>
</section>

<section class="panel">
	<h2>Emails</h2>
	{#if !data.profile.email}
		<p class="muted">Add an email above to get these.</p>
	{/if}
	<form method="POST" action="?/notify" use:enhance={() => async ({ update }) => update({ reset: false })} class="stack-form">
		<label class="check"><input type="checkbox" name="weekly" checked={data.profile.weekly} /> <span>Weekly roundup: new events and what's coming up (Sunday evening)</span></label>
		<label class="check"><input type="checkbox" name="daily" checked={data.profile.daily} /> <span>Daily note, only on days when something happened (joins, votes, comments, spots opening)</span></label>
		{#if msg('notify')?.ok}<p class="hint" role="status">{msg('notify').ok}</p>{/if}
		{#if !data.mailOn}<p class="hint">Email sending isn't switched on for this server yet, so nothing will arrive for now.</p>{/if}
		<button class="btn">Save</button>
	</form>
</section>

<section class="panel">
	<h2>Password</h2>
	<form method="POST" action="?/password" use:enhance class="stack-form">
		<label><span>Current password</span><input type="password" name="current" autocomplete="current-password" required /></label>
		<label><span>New password</span><input type="password" name="password" autocomplete="new-password" minlength="8" required /></label>
		<label><span>New password again</span><input type="password" name="confirm" autocomplete="new-password" minlength="8" required /></label>
		{#if msg('password')?.error}<p class="error" role="alert">{msg('password').error}</p>{:else if msg('password')?.ok}<p class="hint" role="status">{msg('password').ok}</p>{/if}
		<button class="btn">Change password</button>
	</form>
</section>

<section class="panel calendar-sync">
	<h2>Calendar</h2>
	<p class="muted">Subscribe once and everything you're keen on shows up in your calendar app and stays up to date.</p>
	<p class="row-btns">
		<a class="btn primary" href={data.feed.replace(/^https?:/, 'webcal:')}>Subscribe</a>
		<button type="button" class="btn" onclick={copyFeed}>{copied ? 'Copied' : 'Copy link'}</button>
	</p>
	<p class="hint">Private link: anyone who has it can see your plans, so don't share it.</p>
	<form method="POST" action="?/resetCalendar" use:enhance>
		<button class="btn ghost">Make a new link</button>
	</form>
</section>

<section class="panel">
	<h2>Clashes with your calendar</h2>
	<p class="muted">
		Paste your calendar's private iCal link and Invites warns you when an event lands on a day you're busy. Only you see the warnings, nobody else can see your calendar,
		and only busy times (with a short title) are kept. In Google Calendar it's "Secret address in iCal format" in your calendar's settings.
	</p>
	{#if data.cal.on}
		<p class="hint">
			Connected{data.cal.checked_at ? ` · updated ${data.cal.checked_at.slice(0, 16).replace('T', ' ')} UTC` : ''} · {data.cal.entries} busy entr{data.cal.entries === 1 ? 'y' : 'ies'}.
			{#if data.cal.error}<span class="error">Last refresh failed: {data.cal.error}</span>{/if}
		</p>
		<div class="row-btns">
			<form method="POST" action="?/calRefresh" use:enhance><button class="btn">Update now</button></form>
			<form method="POST" action="?/calRemove" use:enhance><button class="btn ghost danger">Disconnect</button></form>
			{#if data.cal.hidden}<form method="POST" action="?/calUnhide" use:enhance><button class="btn ghost">Show the {data.cal.hidden} clash{data.cal.hidden === 1 ? '' : 'es'} I hid</button></form>{/if}
		</div>
	{:else}
		<form method="POST" action="?/calLink" use:enhance={() => async ({ update }) => update({ reset: false })} class="stack-form">
			<label>
				<span>Private iCal link</span>
				<input name="link" type="url" autocomplete="off" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" />
			</label>
			<button class="btn primary">Connect</button>
		</form>
	{/if}
	{#if msg('cal')?.error}<p class="error" role="alert">{msg('cal').error}</p>{:else if msg('cal')?.ok}<p class="hint" role="status">{msg('cal').ok}</p>{/if}
	<p class="hint">If you also subscribe to your Invites feed, those entries are ignored automatically so events don't clash with themselves.</p>
</section>

<section class="panel">
	<h2>Travel times</h2>
	<p class="muted">
		Set a home or work station and events show how long it takes to get there.
		{#if data.stations.home || data.stations.work}
			Now: {[data.stations.home && `home ${data.stations.home}`, data.stations.work && `work ${data.stations.work}`].filter(Boolean).join(', ')}.
		{/if}
	</p>
	<p><a class="btn" href="/stations">Your stations</a></p>
</section>

<section class="panel">
	<h2>Account</h2>
	<div class="row-btns">
		{#if data.person?.is_admin}<a class="btn" href="/admin">Manage people</a>{/if}
		<form method="POST" action="/logout"><button class="btn ghost">Sign out</button></form>
	</div>
</section>
