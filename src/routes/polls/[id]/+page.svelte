<script>
	import { enhance } from '$app/forms';
	let { data, form } = $props();
	let copied = $state(false);
	let showAdd = $state(false);
	let confirmDelete = $state(false);

	async function copy() {
		try {
			await navigator.clipboard.writeText(data.link);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch { /* the box is selectable */ }
	}
	const canNativeShare = typeof navigator !== 'undefined' && !!navigator.share;
	const share = () => navigator.share({ title: data.poll.title, text: `Vote on: ${data.poll.title}`, url: data.link }).catch(() => {});
	const max = $derived(Math.max(1, ...(data.results ?? []).map((o) => o.yesCount)));
</script>

<svelte:head><title>Invites · {data.poll.title}</title></svelte:head>

<a class="back" href="/clubs/{data.poll.club_id}">← {data.poll.club_name}</a>
<h1>{data.poll.title}</h1>

{#if data.gated}
	<p class="muted">This is a poll in {data.poll.club_name}. Join the club to see the results.</p>
	<form method="POST" action="/clubs/{data.poll.club_id}?/join"><button class="btn primary">Join {data.poll.club_name}</button></form>
{:else}
	{#if data.poll.description}<p class="muted">{data.poll.description}</p>{/if}
	<p class="hint">
		{#if data.closed}Closed.{:else if !data.open}Voting has ended.{:else if data.closes_at}Votes close {data.closes_at}.{:else}Open until it's closed by hand.{/if}
	</p>

	{#if data.open}
		<section class="panel">
			<h2>{data.isNew ? 'Poll made. Share the link' : 'Share the link'}</h2>
			<p class="hint">Paste it into your chat. {data.guests_on ? 'Anyone with it can vote, no account needed.' : 'Voting by link is off, so only signed-in people can vote.'}</p>
			<div class="share-box">
				<input readonly value={data.link} onfocus={(e) => e.currentTarget.select()} aria-label="Poll link" />
				<button type="button" class="btn" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
			</div>
			{#if canNativeShare}<button type="button" class="btn ghost" onclick={share}>Share…</button>{/if}
			<p class="row-btns"><a class="btn primary" href={data.link}>{data.unvoted ? `Vote (${data.unvoted} to go)` : 'Change my votes'}</a></p>
		</section>
	{/if}

	<h2 class="section-title">{data.closed ? 'Final result' : 'How it is going'}</h2>
	{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
	<ol class="poll-results">
		{#each data.results as o (o.id)}
			<li class="poll-opt" class:top={o.rank === 1 && o.yesCount > 0}>
				<div class="poll-head">
					<span class="poll-rank">{o.rank}{o.tied ? '=' : ''}</span>
					{#if o.image}<img class="poll-thumb" src="/img/{o.image}" alt="" loading="lazy" />{/if}
					<div class="poll-title">
						<strong>{o.title}</strong>
						{#if o.note}<span class="small muted">{o.note}</span>{/if}
						{#if o.link}<a class="small" href={o.link} target="_blank" rel="noopener noreferrer nofollow">Link</a>{/if}
					</div>
					<span class="count-pill">{o.yesCount}{o.loveCount ? ` · ${o.loveCount} very keen` : ''}</span>
				</div>
				<div class="poll-bar" aria-hidden="true"><span style:width="{(o.yesCount / max) * 100}%"></span></div>
				{#if o.yes.length}
					<p class="small">{#each o.yes as w, i (i)}<span class="poll-who">{w.name}{#if o.love.some((l) => l.name === w.name && l.guest === w.guest)} (very keen){/if}{w.guest ? ' (guest)' : ''}</span>{i < o.yes.length - 1 ? ', ' : ''}{/each}</p>
				{/if}
				{#if o.no.length}
					<details class="small muted"><summary>{o.noCount} not keen</summary>{o.no.map((w) => w.name).join(', ')}</details>
				{/if}
				<div class="row-btns">
					{#if o.event_id}
						<a class="btn" href="/events/{o.event_id}">See the event</a>
					{:else}
						<form method="POST" action="?/makeEvent" use:enhance>
							<input type="hidden" name="option_id" value={o.id} />
							<button class="btn">Make it an event</button>
						</form>
						{#if data.manage}
							<form method="POST" action="?/removeOption" use:enhance>
								<input type="hidden" name="option_id" value={o.id} />
								<button class="btn ghost small">Remove</button>
							</form>
						{/if}
					{/if}
				</div>
			</li>
		{/each}
	</ol>

	{#if data.open && data.suggestionsLeft !== 0}
		<section class="panel">
			<h2>Add an option</h2>
			{#if showAdd}
				<form method="POST" action="?/addOption" enctype="multipart/form-data" class="stack-form" use:enhance={() => async ({ update }) => { await update({ reset: true }); }}>
					<label><span>What is it?</span><input name="title" maxlength="80" required /></label>
					<label><span>Link (optional)</span><input name="link" type="url" inputmode="url" placeholder="https://" /></label>
					<label><span>Note (optional)</span><input name="note" maxlength="300" /></label>
					<label><span>Picture (optional)</span><input name="image" type="file" accept="image/*" /></label>
					<label><span>or a picture link</span><input name="image_url" type="url" inputmode="url" placeholder="https://" /></label>
					{#if form?.addError}<p class="error" role="alert">{form.addError}</p>{/if}
					{#if form?.added}<p class="good">Added {form.added}.</p>{/if}
					<button class="btn primary">Add option</button>
				</form>
			{:else}
				<button type="button" class="btn" onclick={() => (showAdd = true)}>Add an option</button>
			{/if}
		</section>
	{/if}

	{#if data.manage}
		<section class="panel">
			<h2>Manage</h2>
			{#if form?.manageError}<p class="error" role="alert">{form.manageError}</p>{/if}
			{#if data.open}
				<form method="POST" action="?/close" use:enhance><button class="btn">Close the poll now</button></form>
				<p class="hint">Closing tells the club what won.</p>
			{:else}
				<form method="POST" action="?/reopen" use:enhance class="stack-form">
					<label><span>New closing date (optional)</span><input type="date" name="closes_at" min={data.today} /></label>
					<button class="btn">Reopen the poll</button>
				</form>
			{/if}
			<form method="POST" action="?/guests" use:enhance class="row-btns">
				{#if data.guests_on}
					<button class="btn ghost" name="act" value="off">Switch off voting by link</button>
				{:else}
					<button class="btn ghost" name="act" value="on">Switch voting by link back on</button>
				{/if}
				<button class="btn ghost" name="act" value="new">Get a new link</button>
			</form>
			<p class="hint">A new link stops the old one working. Guests who already voted keep their votes.</p>
			{#if data.guests.length}
				<h3>Guests ({data.guests.length})</h3>
				<ul class="member-list">
					{#each data.guests as g (g.id)}
						<li>
							{g.name} <span class="small muted">{g.votes} vote{g.votes === 1 ? '' : 's'}{g.person_id ? ', now has an account' : ''}</span>
							{#if !g.person_id}
								<form method="POST" action="?/guests" use:enhance class="inline">
									<input type="hidden" name="guest_id" value={g.id} />
									<button class="linklike danger" name="act" value="remove">Remove</button>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#if confirmDelete}
				<form method="POST" action="?/delete" use:enhance class="row-btns">
					<button class="btn ghost danger">Yes, delete the poll</button>
					<button type="button" class="btn ghost" onclick={() => (confirmDelete = false)}>Keep it</button>
				</form>
				<p class="hint">Events already made from it are kept.</p>
			{:else}
				<button type="button" class="btn ghost" onclick={() => (confirmDelete = true)}>Delete this poll</button>
			{/if}
		</section>
	{/if}
{/if}
