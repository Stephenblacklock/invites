<script>
	import { enhance } from '$app/forms';
	import { INTEREST, bg, countdown, whenPill, dateText, fmtDate, fmtRange, hue, interestLabel, isRange, priceLabel, rowAmount } from '#lib/format.js';
	import Avatars from '#lib/components/Avatars.svelte';
	import { onMount } from 'svelte';
	import MediaEmbed from '#lib/components/MediaEmbed.svelte';

	let { data, form } = $props();
	const ev = $derived(data.event);
	const member = $derived(data.mine === 'interested');
	const going = $derived(ev.interested.filter((p) => !p.waiting));
	const waiting = $derived(ev.interested.filter((p) => p.waiting));
	const openHeld = $derived(ev.reservations.filter((v) => !v.taken));
	let extraRows = $state(0);
	const full = $derived(ev.capacity != null && ev.going_count + (ev.held_count ?? 0) >= ev.capacity);
	const finished = $derived((ev.end_date || ev.start_date) < data.today);
	const best = $derived(Math.max(0, ...data.options.map((o) => o.voters.length)));
	const err = (where) => (form?.where === where ? form.error : null);

	let copied = $state(false);
	const canNativeShare = typeof navigator !== 'undefined' && !!navigator.share;
	async function copyShare(link) {
		try { await navigator.clipboard.writeText(link); copied = true; setTimeout(() => (copied = false), 2000); } catch { /* select the box instead */ }
	}
	const nativeShare = (link) => navigator.share({ title: ev.title, text: `${ev.title}: take a look`, url: link }).catch(() => {});

	let trip = $state({ loading: true, hasStations: true, rows: [] });
	onMount(async () => {
		if (!ev.location) return (trip = { loading: false, hasStations: true, rows: [] });
		try {
			const res = await fetch(`/events/${ev.id}/travel`);
			const d = await res.json();
			trip = { loading: false, hasStations: d.hasStations, rows: d.rows ?? [] };
		} catch {
			trip = { loading: false, hasStations: true, rows: [] };
		}
	});
</script>

<svelte:head><title>Invites · {ev.title}</title></svelte:head>

<a class="back" href="/plans">← Plans</a>

<header class="event-hero" class:has-image={ev.image} style:--h={hue(ev.title)} style:background-image={bg(ev.image)}>
	<span class="pill">{whenPill(ev, data.today)}</span>
	<h1>{ev.title}</h1>
	<p>{dateText(ev, data.today)}{ev.date_tbd ? ' (rough, date to be confirmed)' : ''}{ev.anytime ? ' · open until enough people are keen' : ''}</p>
</header>

{#if ev.clash?.length}
	<section class="panel clash">
		<h2>In your calendar that day</h2>
		<ul class="member-list">
			{#each ev.clash as c (c.uid + c.when)}
				<li>
					{c.title} <span class="muted small">({c.when})</span>
					<form method="POST" action="?/ignoreClash" use:enhance class="inline-form"><input type="hidden" name="uid" value={c.uid} /><button class="btn ghost small">Not a clash</button></form>
				</li>
			{/each}
		</ul>
		<p class="hint">Only you can see this. It comes from the calendar link in your settings.</p>
	</section>
{/if}

<section class="panel">
	{#if ev.location}
		<p class="meta"><span class="k">Where</span> {ev.location}</p>
	{/if}
	{#if ev.prices.length > 1 || ev.prices[0]?.label}
		<div class="meta">
			<span class="k">Price</span> per person ({priceLabel(ev)})
			<ul class="price-list">
				{#each ev.prices as r, i (i)}
					<li>
						<span>{r.label || 'Ticket'}</span>
						<strong>{rowAmount(r)}</strong>
						{#if r.estimate}<em class="muted">estimate</em>{/if}
					</li>
				{/each}
			</ul>
		</div>
	{:else if priceLabel(ev)}
		<p class="meta">
			<span class="k">Price</span>
			{priceLabel(ev)}{ev.price_min === 0 && ev.price_max == null ? '' : ' per person'}{ev.price_estimate ? ' (estimate)' : ''}
		</p>
	{/if}
	{#if ev.price_tbd}
		<p class="meta"><span class="k">Price</span> To be confirmed</p>
	{/if}
	{#if ev.club_name}
		<p class="meta"><span class="k">Club</span> <a href="/clubs/{ev.club_id}">{ev.club_name}</a></p>
	{/if}
	{#if ev.decide_by && ev.decide_by >= data.today}
		<p class="meta"><span class="k">Decide by</span> {fmtDate(ev.decide_by, data.today)}</p>
	{/if}
	{#if ev.description}<p class="desc">{ev.description}</p>{/if}
	{#if ev.tags.length}
		<p class="tags">
			{#each ev.tags as t (t)}<span class="tag">{t}</span>{/each}
		</p>
	{/if}
	<p class="muted small">Added by {ev.creator_name}</p>
</section>

<section class="panel">
	<h2>
		Who's keen
		<span class="count-pill">{ev.capacity != null ? `${ev.going_count + (ev.held_count ?? 0)} of ${ev.capacity}` : ev.interested.length}</span>
	</h2>
	{#if going.length || openHeld.length}
		<ul class="member-list">
			{#each going as p (p.id)}
				<li><Avatars people={[p]} max={1} label={false} /> {p.name} <span class="meter" role="img" aria-label={interestLabel(p.interest)} title={interestLabel(p.interest)}>{#each [1, 2, 3] as n (n)}<i class:on={n <= p.interest}></i>{/each}</span></li>
			{/each}
			{#each openHeld as v (v.id)}
				<li class="muted">🔖 {v.person ?? 'Held'}{v.note && v.note !== v.person ? ` · ${v.note}` : ''} <span class="small">(held)</span></li>
			{/each}
		</ul>
	{:else}
		<p class="muted">Nobody yet.</p>
	{/if}
	{#if waiting.length}
		<h3 class="sub-title">Waiting list</h3>
		<ul class="member-list">
			{#each waiting as p, i (p.id)}
				<li><Avatars people={[p]} max={1} label={false} /> {p.name} <span class="muted">· #{i + 1}</span></li>
			{/each}
		</ul>
		<p class="hint">If someone drops out, the next person on the list gets their spot.</p>
	{/if}

	{#if !finished}
		{#if member}
			<form method="POST" action="?/interest" class="interest-pick" use:enhance={() => async ({ update }) => update({ reset: false })}>
				<span class="k">How keen are you?</span>
				<div class="interest-opts">
					{#each INTEREST as o (o.level)}
						<button name="level" value={o.level} class="interest-opt" class:on={data.myInterest === o.level} aria-pressed={data.myInterest === o.level}>
							<span class="meter" aria-hidden="true">{#each [1, 2, 3] as n (n)}<i class:on={n <= o.level}></i>{/each}</span>
							{o.label}
						</button>
					{/each}
				</div>
				{#if err('interest')}<p class="error" role="alert">{err('interest')}</p>{/if}
			</form>
			<form method="POST" action="?/leave" use:enhance>
				<button class="btn ghost">Actually, count me out</button>
			</form>
		{:else if data.blocked}
			<p class="hint">🔒 This one is locked{ev.lock_note ? ` (${ev.lock_note})` : ''}. Ask {ev.creator_name} if you want in.</p>
		{:else}
			<form method="POST" action="?/join" use:enhance>
				<button class="btn primary">
					{full ? 'Join the waiting list' : data.mine === 'not_interested' ? "Changed my mind, I'm in" : "I'm interested"}
				</button>
			</form>
		{/if}
	{/if}
	{#if !ev.anytime}<p class="center-link"><a href="/events/{ev.id}/calendar.ics">Add to calendar</a></p>{/if}
</section>

{#if data.canEdit && !finished}
	<section class="panel">
		<h2>Organiser</h2>
		{#if data.counts}
			<p class="hint">{ev.interested.length} interested · {data.counts.passed} passed or left · {data.counts.unseen} haven't swiped yet</p>
		{/if}
		{#if ev.locked}
			<p class="hint">🔒 Locked{ev.lock_note ? `: ${ev.lock_note}` : ''}. Hidden from people who haven't joined; only held-for people can still join.</p>
			<form method="POST" action="?/unlock" use:enhance><button class="btn ghost">Unlock</button></form>
		{:else}
			<form method="POST" action="?/lock" use:enhance class="stack">
				<input name="note" maxlength="80" placeholder="Why? (optional, e.g. Booked for 6)" />
				<button class="btn ghost">Lock this event</button>
			</form>
		{/if}
		{#if ev.capacity != null}
			<h3 class="sub-title">Hold spots</h3>
			<form method="POST" action="?/reserve" use:enhance class="stack">
				{#each [...ev.reservations, ...Array(Math.max(ev.reservations.length ? 0 : 1, 0) + extraRows).fill({ person_id: null, note: '' })] as v, i (i)}
					<div class="row">
						<select name="rv_person" aria-label="Held for">
							<option value="">Other</option>
							{#each data.people as p (p.id)}<option value={p.id} selected={p.id === v.person_id}>{p.name}</option>{/each}
						</select>
						<input name="rv_note" maxlength="40" placeholder="Note" value={v.note} />
					</div>
				{/each}
				{#if err('reserve')}<p class="error" role="alert">{err('reserve')}</p>{/if}
				<button type="button" class="btn ghost" onclick={() => extraRows++}>+ Add another spot</button>
				<button class="btn">Save held spots</button>
				<p class="hint">Clear both fields on a row to release it.</p>
			</form>
		{:else}
			<p class="muted small">Set a number of spots (edit the event) to hold some.</p>
		{/if}
	</section>
{/if}

{#if ev.location}
	<section class="panel">
		<h2>Getting there</h2>
		{#if trip.loading}
			<p class="muted">Working out journey times…</p>
		{:else if !trip.hasStations}
			<p class="muted">Add your home or work station to see how long it takes. <a href="/stations">Set your stations</a></p>
		{:else if trip.rows.length}
			<ul class="trip">
				{#each trip.rows as r (r.kind)}
					<li><strong>{r.minutes} min</strong> from {r.station} <span class="muted small">({r.kind}) · {r.summary}</span></li>
				{/each}
			</ul>
			<p class="hint">A typical evening journey, departing 18:30. Powered by TfL Open Data.</p>
		{:else}
			<p class="muted">Couldn't work out a journey time for this one (it may be outside London).</p>
		{/if}
	</section>
{/if}

{#if ev.media_link}<MediaEmbed link={ev.media_link} />{/if}

{#if member || ev.booking_status}
	<section class="panel">
		<h2>Tickets</h2>
		{#if !ev.booking_status}
			<p class="muted">Nobody's sorting tickets yet.</p>
			{#if member && !finished}
				<form method="POST" action="?/claimBooking" use:enhance>
					<button class="btn primary">I'll book</button>
				</form>
			{/if}
		{:else if ev.booker_id === data.me}
			<p>{ev.booking_status === 'booked' ? "You've booked it." : "You're sorting the tickets."}</p>
			<form method="POST" action="?/markBooked" use:enhance class="inline-form">
				<input name="note" maxlength="120" value={ev.booking_note ?? ''} placeholder="e.g. 4 tickets, £48 each" aria-label="Booking note" />
				<button class="btn primary">{ev.booking_status === 'booked' ? 'Update' : 'Mark as booked'}</button>
			</form>
			<form method="POST" action="?/releaseBooking" use:enhance>
				<button class="btn ghost">Hand back</button>
			</form>
		{:else}
			<p>{ev.booker_name} {ev.booking_status === 'booked' ? 'has booked ✓' : 'is sorting the tickets.'}</p>
			{#if ev.booking_note}<p class="muted">{ev.booking_note}</p>{/if}
			{#if data.canEdit}
				<form method="POST" action="?/releaseBooking" use:enhance>
					<button class="btn ghost">Clear this</button>
				</form>
			{/if}
		{/if}
		{#if err('booking')}<p class="error">{err('booking')}</p>{/if}
	</section>
{/if}

{#if member || ev.chat_link}
	<section class="panel">
		<h2>Group chat</h2>
		{#if ev.chat_link}
			<p>
				<a class="btn primary" href={ev.chat_link} target="_blank" rel="noopener noreferrer">Open the group chat</a>
			</p>
		{:else}
			<p class="muted">No chat link yet. Paste a WhatsApp (or other) invite link so everyone can join.</p>
		{/if}
		{#if member}
			<form method="POST" action="?/link" use:enhance class="inline-form">
				<input type="url" name="chat_link" value={ev.chat_link ?? ''} placeholder="https://chat.whatsapp.com/…" aria-label="Chat link" />
				<button class="btn">{ev.chat_link ? 'Update' : 'Save'}</button>
			</form>
			{#if err('link')}<p class="error">{err('link')}</p>{/if}
		{/if}
	</section>
{/if}

{#if isRange(ev)}
	<section class="panel">
		<h2>Pick a day</h2>
		<p class="muted small">Runs {fmtRange(ev.start_date, ev.end_date, data.today)}. Add the days that work and vote.</p>
		{#if data.options.length}
			<ul class="poll">
				{#each data.options as o (o.id)}
					<li class:leading={best > 0 && o.voters.length === best}>
						<form method="POST" action="?/vote" use:enhance>
							<input type="hidden" name="option" value={o.id} />
							<button class="vote" class:mine={o.mine} disabled={!member || finished} aria-pressed={o.mine}>
								<span class="vote-date">{fmtDate(o.date, data.today)}</span>
								<span class="vote-count">{o.voters.length}</span>
							</button>
						</form>
						<span class="muted small voters">{o.voters.join(', ') || 'No votes yet'}</span>
						{#if data.canEdit}
							<form method="POST" action="?/removeOption" use:enhance>
								<input type="hidden" name="option" value={o.id} />
								<button class="linklike danger" aria-label="Remove {fmtDate(o.date, data.today)}">Remove</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		{#if member && !finished}
			<form method="POST" action="?/addOption" use:enhance class="inline-form">
				<input type="date" name="date" min={ev.start_date > data.today ? ev.start_date : data.today} max={ev.end_date} aria-label="Add a date" required />
				<button class="btn">Add date</button>
			</form>
		{:else if !member}
			<p class="muted small">Join the group to add dates and vote.</p>
		{/if}
		{#if err('poll')}<p class="error">{err('poll')}</p>{/if}
	</section>
{/if}

{#if !finished && !ev.locked}
	<section class="panel">
		<h2>Share a preview</h2>
		<p class="hint">Send a friend a link: they see this event as a card, and if they're keen they can make an account. It holds up to 5 people and runs out after 14 days.</p>
		{#if form?.where === 'share' && form.link}
			<div class="share-box">
				<input readonly value={form.link} onfocus={(e) => e.currentTarget.select()} aria-label="Share link" />
				<button type="button" class="btn" onclick={() => copyShare(form.link)}>{copied ? 'Copied' : 'Copy'}</button>
			</div>
			{#if canNativeShare}<button type="button" class="btn ghost" onclick={() => nativeShare(form.link)}>Share…</button>{/if}
		{:else}
			<form method="POST" action="?/share" use:enhance={() => async ({ update }) => update({ reset: false })}>
				<button class="btn">Get a share link</button>
			</form>
		{/if}
		{#if err('share')}<p class="error" role="alert">{err('share')}</p>{/if}
		{#if data.share.joined || data.share.passes}
			<p class="small muted">{data.share.joined} joined through your link{data.share.passes ? `, ${data.share.passes} passed${data.share.more_yes ? ` (${data.share.more_yes} keen to see more)` : ''}` : ''}{data.share.left ? `, ${data.share.left} places left` : ''}.</p>
		{/if}
		{#if data.share.active}
			<form method="POST" action="?/unshare" use:enhance><button class="btn ghost small">Switch my link off</button></form>
		{/if}
	</section>
{/if}

{#if data.review.open && data.review.can}
	<section class="panel">
		<h2>How was it?</h2>
		<p class="hint">Anonymous. Only the average shows, once two people have rated it.</p>
		<form method="POST" action="?/rate" use:enhance={() => async ({ update }) => update({ reset: false })}>
			<div class="rate-opts">
				{#each [[1, '1 · Meh'], [2, '2 · Good'], [3, '3 · Loved it'], [0, "Didn't go"]] as [n, label] (n)}
					<button name="score" value={n} class="btn rate-opt" class:on={data.review.mine === n} aria-pressed={data.review.mine === n}>{label}</button>
				{/each}
			</div>
		</form>
		{#if err('rate')}<p class="error" role="alert">{err('rate')}</p>{/if}
		{#if data.review.mine !== null}
			<form method="POST" action="?/unrate" use:enhance><button class="btn ghost small">Clear my answer</button></form>
		{/if}
	</section>
{/if}
{#if ev.rating}
	<p class="center-link muted">Rated {ev.rating.average} / 3 by {ev.rating.count} people</p>
{/if}

<section class="panel">
	<h2>Chat</h2>
	{#if data.comments.length}
		<ul class="comments">
			{#each data.comments as c (c.id)}
				<li>
					<strong>{c.name}</strong>
					<span>{c.body}</span>
					{#if c.person_id === data.person.id}
						<form method="POST" action="?/deleteComment" use:enhance>
							<input type="hidden" name="id" value={c.id} />
							<button class="linklike danger" aria-label="Delete your message">Delete</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">No messages yet. Use this for quick logistics, or put the real chat link above.</p>
	{/if}
	{#if member}
		<form method="POST" action="?/comment" use:enhance={() => async ({ update }) => update({ reset: true })} class="inline-form">
			<input name="body" maxlength="500" placeholder="Meet at 6 by the entrance?" aria-label="Message" required />
			<button class="btn">Send</button>
		</form>
	{/if}
	{#if err('comment')}<p class="error">{err('comment')}</p>{/if}
</section>

{#if data.canEdit}
	<section class="panel owner">
		<h2>Your event</h2>
		<p>
			<a class="btn" href="/events/{ev.id}/edit">Edit details</a>
		</p>
		<form
			method="POST"
			action="?/delete"
			use:enhance={({ cancel }) => {
				if (!confirm('Delete this event for everyone?')) cancel();
			}}
		>
			<button class="btn danger">Delete event</button>
		</form>
		{#if err('delete')}<p class="error">{err('delete')}</p>{/if}
	</section>
{/if}
