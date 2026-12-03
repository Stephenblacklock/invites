<script>
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { INTEREST, hue } from '#lib/format.js';

	let { data, form } = $props();

	let queue = $state(untrack(() => (data.mode === 'vote' ? [...data.pending] : [])));
	let stage = $state('cards'); // cards -> add -> end
	let failure = $state('');
	let dx = $state(0);
	let dragging = $state(false);
	let leaving = $state(0);
	let busy = false;
	let startX = 0;
	let history = $state([]);
	let adding = $state(false);
	let sheet = $state(null); // { option, level } right after saying keen

	const top = $derived(queue[0]);
	const total = $derived(data.mode === 'vote' ? data.total : 0);
	const left = $derived(queue.length);

	$effect(() => {
		if (stage === 'cards' && data.mode === 'vote' && queue.length === 0) stage = data.canAdd ? 'add' : 'end';
	});

	const img = (o) => (o.image ? `url(/p/${data.token}/img/${o.image})` : undefined);

	async function send(optionId, vote) {
		try {
			const res = await fetch(`/p/${data.token}/vote`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ option_id: optionId, vote })
			});
			if (res.status === 409) return 'closed';
			return res.ok;
		} catch {
			return false;
		}
	}

	async function decide(o, vote) {
		queue = queue.filter((x) => x.id !== o.id);
		history = [...history, o];
		const ok = await send(o.id, vote);
		if (ok === true) failure = '';
		else {
			failure = ok === 'closed' ? 'This poll has just closed.' : "Couldn't save that vote. Check your connection.";
			queue = [o, ...queue];
			history = history.filter((h) => h.id !== o.id);
		}
	}

	function commit(vote) {
		if (busy || !top) return;
		busy = true;
		leaving = vote === 0 ? -1 : 1;
		const o = top;
		setTimeout(() => {
			leaving = 0;
			dx = 0;
			busy = false;
			decide(o, vote === 1 ? 2 : vote);
			// saved as keen (2) already; the sheet lets them dial it up or down
			if (vote === 1) sheet = { option: o, level: 2 };
		}, 200);
	}

	async function setLevel(n) {
		const o = sheet.option;
		sheet = { option: o, level: n };
		if ((await send(o.id, n)) !== true) failure = "Couldn't save how keen you are.";
		setTimeout(() => {
			if (sheet?.option.id === o.id) sheet = null;
		}, 450);
	}

	async function undo() {
		sheet = null;
		if (busy || !history.length) return;
		const o = history[history.length - 1];
		history = history.slice(0, -1);
		queue = [o, ...queue];
		stage = 'cards';
		await send(o.id, null);
	}

	function down(e) {
		if (busy || e.target.closest('a, button')) return;
		dragging = true;
		startX = e.clientX;
		e.currentTarget.setPointerCapture?.(e.pointerId);
	}
	function move(e) {
		if (dragging) dx = e.clientX - startX;
	}
	function up() {
		if (!dragging) return;
		dragging = false;
		if (dx > 90) commit(1);
		else if (dx < -90) commit(0);
		else dx = 0;
	}
</script>

<svelte:head><title>Invites · {data.poll?.title ?? 'Poll'}</title></svelte:head>

<main class="share-page">
	{#if data.mode === 'dead'}
		<div class="center-page">
			<div class="brand-mark" aria-hidden="true"><img src="/icon.svg" alt="" width="72" height="72" /></div>
			<h1>Invites</h1>
			<p class="error" role="alert">This poll link isn't valid any more. Ask whoever sent it for a new one.</p>
		</div>
	{:else if data.mode === 'closed'}
		<div class="center-page">
			<h1>{data.poll.title}</h1>
			<p class="muted">This poll has closed.</p>
			{#if data.member}<a class="btn primary" href="/polls/{data.pollId}">See the results</a>{/if}
		</div>
	{:else if data.mode === 'off'}
		<div class="center-page">
			<h1>{data.poll.title}</h1>
			<p class="muted">Voting by link is switched off for this poll. Ask whoever sent it for an invite.</p>
		</div>
	{:else if data.mode === 'name'}
		<div class="center-page">
			<div class="brand-mark" aria-hidden="true"><img src="/icon.svg" alt="" width="72" height="72" /></div>
			<h1>{data.poll.title}</h1>
			<p class="muted">A poll from {data.poll.club}.{data.poll.closes_at ? ` Votes close ${data.poll.closes_at}.` : ''}</p>
			{#if data.poll.description}<p>{data.poll.description}</p>{/if}
			<form method="POST" action="?/name" class="stack-form">
				<label>
					<span>Your name, so people can see who's keen on what</span>
					<input name="name" maxlength="30" autocomplete="given-name" value={form?.name ?? ''} required />
				</label>
				{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
				<button class="btn primary">Start voting</button>
			</form>
			<p class="hint">No account needed. Your name is shown next to your votes.</p>
		</div>
	{:else if data.mode === 'vote'}
		{#if stage === 'cards' && top}
			<p class="share-from"><strong>{data.poll.title}</strong> · {data.poll.club}<br /><span class="hint">{total - left + 1} of {total} · voting as {data.voter.name}</span></p>
			<div class="deck share-deck">
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<article
					class="card top"
					class:dragging
					style:--h={hue(top.title)}
					style:transform={leaving ? `translateX(${leaving * 120}%) rotate(${leaving * 14}deg)` : `translateX(${dx}px) rotate(${dx / 18}deg)`}
					onpointerdown={down}
					onpointermove={move}
					onpointerup={up}
					onpointercancel={up}
				>
					<div class="banner" class:has-image={top.image} style:background-image={img(top)}>
						<span class="pill">Option</span>
					</div>
					<div class="card-body">
						<h2>{top.title}</h2>
						{#if top.note}<p class="desc clamp">{top.note}</p>{/if}
						{#if top.link}<p><a href={top.link} target="_blank" rel="noopener noreferrer nofollow">Have a look</a></p>{/if}
						{#if top.added_by_name}<p class="hint">Suggested by {top.added_by_name}</p>{/if}
					</div>
					<span class="stamp keen" style:opacity={Math.max(0, Math.min(1, dx / 90))}>Keen</span>
					<span class="stamp pass" style:opacity={Math.max(0, Math.min(1, -dx / 90))}>Nope</span>
				</article>
			</div>
			<div class="actions">
				<button class="round pass" aria-label="Not for me" onclick={() => commit(0)}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
					<span>Nope</span>
				</button>
				<button class="round undo" aria-label="Undo" onclick={undo} disabled={!history.length}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-2" /></svg>
					<span>Undo</span>
				</button>
				<button class="round keen" aria-label="Keen" onclick={() => commit(1)}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
					<span>Keen</span>
				</button>
			</div>
			{#if failure}<p class="error" role="alert">{failure}</p>{/if}
		{:else if stage === 'add'}
			<div class="center-page">
				<h1>Got an idea?</h1>
				<p class="muted">Add an option to {data.poll.title}. It goes to everyone else to vote on.</p>
				{#if form?.added}<p class="good">Added {form.added}. Add another, or you're done.</p>{/if}
				<form
					method="POST"
					action="?/add"
					enctype="multipart/form-data"
					class="stack-form"
					use:enhance={() => {
						adding = true;
						return async ({ update }) => {
							await update({ reset: true, invalidateAll: false });
							adding = false;
						};
					}}
				>
					<label><span>What is it?</span><input name="title" maxlength="80" value={form?.draft?.title ?? ''} required /></label>
					<label><span>Link (optional)</span><input name="link" type="url" inputmode="url" placeholder="https://" value={form?.draft?.link ?? ''} /></label>
					<label><span>Note (optional)</span><textarea name="note" rows="2" maxlength="300">{form?.draft?.note ?? ''}</textarea></label>
					<label><span>Picture (optional)</span><input name="image" type="file" accept="image/*" /></label>
					<label><span>or a picture link</span><input name="image_url" type="url" inputmode="url" placeholder="https://" /></label>
					{#if form?.addError}<p class="error" role="alert">{form.addError}</p>{/if}
					<button class="btn primary" disabled={adding}>Add option</button>
				</form>
				<p><button class="btn ghost" type="button" onclick={() => (stage = 'end')}>{form?.added ? "I'm done" : 'Skip, I have nothing to add'}</button></p>
				{#if history.length}<p class="small"><button class="linklike" type="button" onclick={undo}>Back to the last option</button></p>{/if}
			</div>
		{:else}
			<div class="center-page">
				<div class="brand-mark" aria-hidden="true"><img src="/icon.svg" alt="" width="72" height="72" /></div>
				<h1>Votes recorded</h1>
				<p class="muted">Thanks{data.voter.kind === 'guest' ? `, ${data.voter.name}` : ''}. Your votes on {data.poll.title} are in.</p>
				{#if data.voter.kind === 'person'}
					<a class="btn primary" href={data.member ? `/polls/${data.pollId}` : '/'}>{data.member ? 'See how it is going' : 'Back to Invites'}</a>
				{:else if data.canSignUp}
					<p class="muted">Want to see what else {data.poll.club} have on? Make an account and your votes come with you.</p>
					<form method="POST" action="?/signup" class="stack-form">
						{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
						<button class="btn primary">Make an account as {data.voter.name}</button>
					</form>
					<p class="hint">Next you'll pick a password.</p>
				{/if}
			</div>
		{/if}
	{/if}
	{#if sheet}
		<div class="sheet" role="dialog" aria-label="How keen are you?">
			<p class="sheet-title">You're in for <strong>{sheet.option.title}</strong>. How keen?</p>
			<div class="interest-opts">
				{#each INTEREST as o (o.level)}
					<button class="interest-opt" class:on={sheet.level === o.level} onclick={() => setLevel(o.level)}>
						<span class="meter" aria-hidden="true">{#each [1, 2, 3] as n (n)}<i class:on={n <= o.level}></i>{/each}</span>
						{o.label}
						<small>{o.hint}</small>
					</button>
				{/each}
			</div>
			<button class="linklike" onclick={() => (sheet = null)}>Skip</button>
		</div>
	{/if}
</main>
