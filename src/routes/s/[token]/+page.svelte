<script>
	import { bg, dateText, flags, hue, whenPill } from '#lib/format.js';

	let { data, form } = $props();
	const ev = $derived(data.event);
	const who = $derived(data.sharer ?? 'Someone');
</script>

<svelte:head><title>Invites · {ev ? ev.title : 'Invite'}</title></svelte:head>

<main class="share-page">
	{#if data.mode === 'dead'}
		<div class="center-page">
			<div class="brand-mark" aria-hidden="true"><img src="/icon.svg" alt="" width="72" height="72" /></div>
			<h1>Invites</h1>
			<p class="error" role="alert">This link isn't valid any more. Ask whoever sent it for a new one.</p>
		</div>
	{:else if data.mode === 'locked'}
		<div class="center-page">
			<h1>{ev.title}</h1>
			<p class="muted">This one isn't taking more people right now. Ask {who} what's next.</p>
		</div>
	{:else if data.mode === 'card'}
		<p class="share-from"><strong>{who}</strong> thought you'd like this</p>
		<div class="deck share-deck">
			<article class="card top" style:--h={hue(ev.title)}>
				<div class="banner" class:has-image={ev.image} style:background-image={bg(ev.image)}>
					<span class="pill">{whenPill(ev, data.today)}</span>
					<span class="banner-date">{dateText(ev, data.today)}</span>
				</div>
				<div class="card-body">
					<h2>{ev.title}</h2>
					{#if ev.location}<p class="loc">{ev.location}</p>{/if}
					{#if flags(ev, data.today).length}
						<p class="flags">{#each flags(ev, data.today) as f, i (i)}<span class="flag" class:urgent={f.urgent} class:good={f.good}>{f.text}</span>{/each}</p>
					{/if}
					{#if ev.description}<p class="desc clamp">{ev.description}</p>{/if}
					{#if ev.tags.length}<p class="tags">{#each ev.tags as t (t)}<span class="tag">{t}</span>{/each}</p>{/if}
				</div>
			</article>
		</div>
		<div class="actions">
			<form method="POST" action="?/pass">
				<button class="round pass" aria-label="Not for me">
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
					<span>Not for me</span>
				</button>
			</form>
			<a class="round keen" href="?step=yes" aria-label="Interested">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
				<span>Interested</span>
			</a>
		</div>
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
	{:else if data.mode === 'signup'}
		<div class="center-page">
			<div class="brand-mark" aria-hidden="true"><img src="/icon.svg" alt="" width="72" height="72" /></div>
			<h1>{data.keen ? "You're in the running" : 'Come and have a look'}</h1>
			<p class="muted">
				{data.keen
					? `Make an account to be counted in for ${ev.title} and see who else is keen.`
					: `Invites is a small friend group's swipe-and-plan app. Make an account to see what else is on.`}
			</p>
			{#if data.full}
				<p class="error" role="alert">This link is full. Ask {who} for a new one.</p>
			{:else}
				<form method="POST" action="?/join" class="stack-form">
					<input type="hidden" name="keen" value={data.keen ? '1' : '0'} />
					<label>
						<span>Your name</span>
						<input name="name" maxlength="30" autocomplete="given-name" value={form?.name ?? ''} required />
					</label>
					{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
					<button class="btn primary">Continue</button>
				</form>
				<p class="hint">Next you'll pick a password.</p>
			{/if}
			<p class="small"><a href="?">Back</a></p>
		</div>
	{:else if data.mode === 'passed'}
		<div class="center-page">
			<div class="brand-mark" aria-hidden="true"><img src="/icon.svg" alt="" width="72" height="72" /></div>
			<h1>Noted, thanks</h1>
			<p class="muted">Are you interested in checking out other events {who}'s lot have on?</p>
			<form method="POST" action="?/more" class="stack-form">
				<button class="btn primary" name="answer" value="yes">Yes, show me</button>
				<button class="btn ghost" name="answer" value="no">No thanks</button>
			</form>
			{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
		</div>
	{:else if data.mode === 'bye'}
		<div class="center-page">
			<div class="brand-mark" aria-hidden="true"><img src="/icon.svg" alt="" width="72" height="72" /></div>
			<h1>All good</h1>
			<p class="muted">Thanks for taking a look. If you change your mind, the link still works for a couple of weeks.</p>
		</div>
	{/if}
</main>
