<script>
	import { enhance } from '$app/forms';
	let { data, form } = $props();
	let copied = $state(null);
	let kind = $state('one');
	async function copyInvite(i, asMessage = false) {
		const url = `${data.origin}/join/${i.token}`;
		const limit = i.max_uses > 1 ? `works for up to ${i.max_uses} people, for 14 days` : 'works once, for 14 days';
		const text = asMessage
			? `Join our events app: swipe on gigs, films and nights out and see which friends are keen. Open this, type your name and you're in (link ${limit}): ${url}`
			: url;
		try {
			await navigator.clipboard.writeText(text);
			copied = (asMessage ? 'm' : 'i') + i.id;
			setTimeout(() => (copied = null), 2000);
		} catch {
			window.prompt('Copy this', text);
		}
	}
	/** "today", "3 days ago"… from a UTC 'YYYY-MM-DD HH:MM:SS' stamp */
	function seen(ts) {
		if (!ts) return 'Not seen since this feature';
		const mins = Math.floor((Date.now() - new Date(ts.replace(' ', 'T') + 'Z').getTime()) / 60000);
		if (mins < 60) return 'Seen just now';
		if (mins < 1440) return `Seen ${Math.floor(mins / 60)}h ago`;
		const days = Math.floor(mins / 1440);
		return days === 1 ? 'Seen yesterday' : `Seen ${days} days ago`;
	}
	async function copy(p) {
		const url = `${data.origin}/join/${p.token}`;
		try {
			await navigator.clipboard.writeText(url);
			copied = p.id;
			setTimeout(() => (copied = null), 2000);
		} catch {
			window.prompt('Copy this link', url);
		}
	}
</script>

<svelte:head><title>Invites · Admin</title></svelte:head>

<h1>Admin</h1>
<p class="muted">People sign in with their name or email and their own password. A link only works until they've picked a password. "Reset sign-in" clears their password and makes a fresh link for them to start again.</p>
{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}

<section class="panel">
	<h2>Invite someone new</h2>
	<p class="muted">Make a link and send it. They open it, type their own name and they're in. Links expire after 14 days.</p>
	<form method="POST" action="?/invite" use:enhance class="stack-form">
		<div class="row-btns">
			<select name="kind" bind:value={kind} aria-label="Who is it for">
				<option value="one">One person</option>
				<option value="group">A group chat</option>
			</select>
			{#if kind === 'group'}
				<label class="inline">Up to <input name="max" type="number" min="2" max="50" value="15" style="width:4.5rem" /> people</label>
			{/if}
		</div>
		<input name="note" maxlength="40" placeholder={kind === 'group' ? 'Which chat? e.g. Darts group' : "Who's it for? (optional)"} />
		<button class="btn primary">Make invite link</button>
	</form>
	{#each data.invites as i (i.id)}
		{@const full = i.uses >= i.max_uses}
		<div class="invite-row">
			<div>
				<strong>{i.note || (i.max_uses > 1 ? 'Group invite' : 'Open invite')}</strong>
				<span class="hint">
					{i.max_uses > 1 ? ` ${i.uses} of ${i.max_uses} joined` : full ? ' joined' : ''}{i.expired ? ' (expired)' : ''}
				</span>
				{#if i.joined}<div class="hint">{i.joined}</div>{/if}
			</div>
			{#if !full && !i.expired}
				<div class="row-btns">
					<button type="button" class="btn primary" onclick={() => copyInvite(i, true)}>{copied === 'm' + i.id ? 'Copied' : 'Copy message'}</button>
					<button type="button" class="btn" onclick={() => copyInvite(i)}>{copied === 'i' + i.id ? 'Copied' : 'Copy link'}</button>
					<form method="POST" action="?/revokeInvite" use:enhance>
						<input type="hidden" name="id" value={i.id} />
						<button class="btn ghost">Revoke</button>
					</form>
				</div>
			{/if}
		</div>
	{/each}
</section>

<section class="panel">
	<h2>Main tags</h2>
	<p class="muted">These show as filter chips on the deck and as quick picks on the event form. Every other tag still works, tucked behind "More".</p>
	<form method="POST" action="?/primaryTags" use:enhance class="stack-form">
		<input name="tags" value={data.primaryTags.join(', ')} placeholder="gig, cinema, sport, food" />
		<button class="btn">Save main tags</button>
	</form>
	<p class="hint">In use: {data.tagsInUse.map((t) => `${t.tag} (${t.count})`).join(', ') || 'none yet'}</p>
</section>

<h2>People</h2>
{#if form?.removed}<p class="hint" role="status">Deleted {form.removed}{form.moved ? `; ${form.moved} event${form.moved === 1 ? '' : 's'} moved to you` : ''}.</p>{/if}
<ul class="admin-people">
	{#each data.people as p (p.id)}
		<li class="panel">
			<div>
				<strong>{p.name}</strong>
				{#if p.is_admin}<span class="hint"> admin</span>{/if}
				{#if p.disabled}<span class="hint"> paused</span>{/if}
				<div class="trail" aria-label="Sign-up progress">
					{#each [['Link', true], ['Opened', !!p.invite_used_at || p.has_password], ['Password', p.has_password], ['Email', p.has_email]] as [label, done] (label)}
						<span class="step" class:done>{done ? '✓' : '○'} {label}</span>
					{/each}
				</div>
				<div class="hint">
					{p.has_password ? seen(p.last_seen) : 'No sign-in yet'} · joined via {p.joined_via}
				</div>
				<div class="stats">
					<span class="stat good">{p.yes} yes</span>
					<span class="stat">{p.no} no</span>
					<span class="stat" class:todo={p.todo > 0}>{p.todo} to go</span>
					{#if p.events_made}<span class="stat">{p.events_made} event{p.events_made === 1 ? '' : 's'} added</span>{/if}
					{#if p.poll_votes}<span class="stat">{p.poll_votes} poll vote{p.poll_votes === 1 ? '' : 's'}</span>{/if}
					{#if p.polls_made}<span class="stat">{p.polls_made} poll{p.polls_made === 1 ? '' : 's'} made</span>{/if}
					{#if p.ratings}<span class="stat">{p.ratings} rating{p.ratings === 1 ? '' : 's'}</span>{/if}
				</div>
				{#if p.yes + p.no + p.todo > 0}
					<div class="bar" aria-hidden="true">
						<i class="y" style:flex={p.yes}></i><i class="n" style:flex={p.no}></i><i class="t" style:flex={p.todo}></i>
					</div>
				{/if}
			</div>
			<div class="row-btns">
				{#if !p.has_password}<button type="button" class="btn" onclick={() => copy(p)}>{copied === p.id ? 'Copied' : 'Copy link'}</button>{/if}
				<form method="POST" action="?/reset" use:enhance>
					<input type="hidden" name="id" value={p.id} />
					<button class="btn ghost" title="Clears their password, signs them out everywhere and makes a new link">Reset sign-in</button>
				</form>
				{#if p.id !== data.meId}
					<form method="POST" action={p.disabled ? '?/resume' : '?/pause'} use:enhance>
						<input type="hidden" name="id" value={p.id} />
						<button class="btn ghost">{p.disabled ? 'Resume' : 'Pause'}</button>
					</form>
					<details class="del" open={form?.removeId === p.id}>
						<summary class="btn ghost danger">Delete</summary>
						<form method="POST" action="?/remove" use:enhance class="stack-form">
							<input type="hidden" name="id" value={p.id} />
							<p class="hint">Permanent. Their swipes, comments, votes and ratings go.{p.events_made ? ` Their ${p.events_made} event${p.events_made === 1 ? '' : 's'} move to you.` : ''} Type <strong>{p.name}</strong> to confirm.</p>
							<input name="confirm" autocomplete="off" aria-label="Type the name to confirm" />
							{#if form?.removeId === p.id && form?.error}<p class="error" role="alert">{form.error}</p>{/if}
							<button class="btn danger">Delete {p.name}</button>
						</form>
					</details>
				{/if}
			</div>
		</li>
	{/each}
</ul>

<section class="panel">
	<h2>Emails</h2>
	<p class="muted">
		{data.mailOn ? 'Email sending is on.' : 'Email sending is off: set RESEND_API_KEY and MAIL_FROM on the container.'}
		People get a daily note only on days something happened, and a weekly roundup on Sunday evening.
	</p>
	<form method="POST" action="?/digestNote" use:enhance={() => async ({ update }) => update({ reset: false })} class="stack-form">
		<label>
			<span>Note for the next weekly roundup (a new feature, a heads-up). It goes out once, then clears.</span>
			<textarea name="note" rows="3" maxlength="600">{data.digestNote}</textarea>
		</label>
		<button class="btn">Save note</button>
	</form>
	<div class="row-btns">
		<form method="POST" action="?/sendNow" use:enhance><input type="hidden" name="kind" value="daily" /><button class="btn ghost">Send daily notes now</button></form>
		<form method="POST" action="?/sendNow" use:enhance><input type="hidden" name="kind" value="weekly" /><button class="btn ghost">Send weekly roundup now</button></form>
	</div>
	{#if form?.sent !== undefined}<p class="hint" role="status">{form.sent} email{form.sent === 1 ? '' : 's'} sent.</p>{/if}
</section>

<style>
	.admin-people { list-style: none; padding: 0; display: grid; gap: 0.5rem; }
	.invite-row { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; padding: 0.5rem 0; }
	.admin-people li { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
	.admin-people li > div:first-child { flex: 1 1 14rem; min-width: 0; }
	.trail { display: flex; gap: 0.6rem; flex-wrap: wrap; font-size: 0.8rem; color: var(--muted); margin: 0.25rem 0; }
	.step.done { color: var(--ink); font-weight: 600; }
	.stats { display: flex; gap: 0.4rem; flex-wrap: wrap; margin-top: 0.4rem; }
	.stat { font-size: 0.78rem; padding: 0.1rem 0.5rem; border-radius: 999px; background: var(--card); border: 1px solid var(--line); }
	.stat.good { background: var(--accent); color: var(--accent-ink); border-color: transparent; }
	.stat.todo { border-color: var(--danger); }
	.bar { display: flex; height: 6px; border-radius: 3px; overflow: hidden; margin-top: 0.4rem; background: var(--line); }
	.bar i { display: block; }
	.bar .y { background: var(--accent); }
	.bar .n { background: var(--muted); opacity: 0.6; }
	.bar .t { background: transparent; }
	.del { flex-basis: 100%; }
	.del summary { list-style: none; cursor: pointer; display: inline-block; }
	.del summary::-webkit-details-marker { display: none; }
</style>
