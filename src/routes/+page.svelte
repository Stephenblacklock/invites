<script>
	import { onMount, untrack } from 'svelte';
	import { INTEREST, bg, countdown, flags, fmtRange, hue, whenPill, dateText } from '#lib/format.js';
	import Avatars from '#lib/components/Avatars.svelte';
	import Welcome from '#lib/components/Welcome.svelte';

	let { data } = $props();

	let deck = $state(untrack(() => data.events));
	// Cards (one at a time, swipe) or a list of everything open; remembered on this device, or forced with ?view=list
	let view = $state(untrack(() => data.view ?? 'cards'));
	onMount(() => {
		if (data.view) return;
		try {
			if (localStorage.getItem('invites_view') === 'list') view = 'list';
		} catch { /* storage blocked: stay on cards */ }
	});
	function setView(v) {
		view = v;
		try { localStorage.setItem('invites_view', v); } catch { /* ignore */ }
	}
	const byDate = $derived([...visible].sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id));
	const months = $derived(
		byDate.reduce((acc, e) => {
			const label = new Date(e.start_date + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
			(acc.at(-1)?.label === label ? acc.at(-1).items : (acc.push({ label, items: [] }), acc.at(-1).items)).push(e);
			return acc;
		}, [])
	);

	let history = $state([]);
	let activeTag = $state(null);
	let dx = $state(0);
	let dragging = $state(false);
	let leaving = $state(0); // -1 pass, 1 interested
	let busy = false;
	let toast = $state(null);
	let toastTimer;
	let failure = $state('');
	let sheet = $state(null); // { event, level } after swiping interested
	let sheetTimer;

	const allTags = $derived([...new Set(deck.flatMap((e) => e.tags))].sort());
	let showMore = $state(false);
	const primaryShown = $derived(data.primaryTags.filter((t) => allTags.includes(t)));
	const otherTags = $derived(allTags.filter((t) => !data.primaryTags.includes(t)));
	const visible = $derived(activeTag ? deck.filter((e) => e.tags.includes(activeTag)) : deck);
	const top = $derived(visible[0]);
	const next = $derived(visible[1]);

	$effect(() => {
		// if the active tag has no events left, fall back to everything
		if (activeTag && !deck.some((e) => e.tags.includes(activeTag))) activeTag = null;
	});

	async function send(eventId, decision, interest) {
		try {
			const res = await fetch('/api/swipe', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ eventId, decision, interest })
			});
			if (!res.ok) throw new Error(String(res.status));
			return true;
		} catch {
			return false;
		}
	}

	function showToast(t) {
		toast = t;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = null), 4500);
	}

	async function decide(ev, dir) {
		deck = deck.filter((e) => e.id !== ev.id);
		history = [...history, ev];
		const ok = await send(ev.id, dir > 0 ? 'interested' : 'not_interested');
		if (!ok) {
			failure = "Couldn't save that swipe. Check your connection.";
			deck = [ev, ...deck];
			history = history.filter((h) => h.id !== ev.id);
		} else {
			failure = '';
			if (dir > 0) {
				// saved as "keen" (2) already; the sheet lets them dial it up or down
				sheet = { event: ev, level: 2 };
				clearTimeout(sheetTimer);
				sheetTimer = setTimeout(() => (sheet = null), 8000);
			}
		}
	}

	function commit(dir) {
		if (busy || !top) return;
		busy = true;
		leaving = dir;
		const ev = top;
		setTimeout(() => {
			leaving = 0;
			dx = 0;
			busy = false;
			decide(ev, dir);
		}, 220);
	}

	// "I'll come back to it": to the back of the deck, saved so it stays there next time
	async function later() {
		if (busy || !top) return;
		if (deck.length < 2) return showToast({ text: "That's the only one left, so it's staying put." });
		const ev = top;
		deck = [...deck.filter((e) => e.id !== ev.id), ev];
		sheet = null;
		if (!(await send(ev.id, 'later'))) failure = "Couldn't save that. It'll be back at the front next time.";
		else failure = '';
	}

	async function setLevel(n) {
		if (!sheet) return;
		const ev = sheet.event;
		sheet = { event: ev, level: n };
		clearTimeout(sheetTimer);
		const ok = await send(ev.id, 'interest', n);
		if (!ok) failure = "Couldn't save how keen you are.";
		else {
			failure = '';
			const others = ev.interested.length;
			sheet = null;
			showToast({
				text: others ? `You're in. ${others} other${others === 1 ? ' is' : 's are'} keen.` : "You're in. You're first!",
				href: `/events/${ev.id}`
			});
		}
	}

	async function undo() {
		sheet = null;
		if (busy || !history.length) return;
		const ev = history[history.length - 1];
		history = history.slice(0, -1);
		deck = [ev, ...deck];
		toast = null;
		if (!(await send(ev.id, 'undo'))) failure = "Couldn't undo that on the server.";
	}

	// ---- drag handling
	let start = null;
	function down(e) {
		if (busy || e.target.closest('a, button')) return;
		start = { x: e.clientX, y: e.clientY, id: e.pointerId };
	}
	function move(e) {
		if (!start || e.pointerId !== start.id) return;
		const mx = e.clientX - start.x;
		const my = e.clientY - start.y;
		if (!dragging) {
			if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) {
				dragging = true;
				e.currentTarget.setPointerCapture(e.pointerId);
			} else return;
		}
		dx = mx;
	}
	function up(e) {
		if (!start) return;
		start = null;
		if (!dragging) return;
		dragging = false;
		if (dx > 110) commit(1);
		else if (dx < -110) commit(-1);
		else dx = 0;
	}

	function key(e) {
		if (view === 'list' || e.target.closest('input, textarea, select')) return;
		if (e.key === 'ArrowRight') commit(1);
		else if (e.key === 'ArrowLeft') commit(-1);
		else if (e.key === 'z' || e.key === 'Backspace') undo();
	}

	const tilt = $derived(leaving ? leaving * 22 : dx / 18);
	const shift = $derived(leaving ? leaving * 140 + 'vw' : dx + 'px');
	const keenOpacity = $derived(Math.max(0, Math.min(1, (leaving > 0 ? 1 : dx) / 100)));
	const passOpacity = $derived(Math.max(0, Math.min(1, (leaving < 0 ? 1 : -dx) / 100)));
</script>

<svelte:window onkeydown={key} />
<svelte:head><title>Invites</title></svelte:head>

<Welcome joinLink={data.welcome.joinLink} friends={data.welcome.friends} />

{#if allTags.length > 1}
	<div class="chips" role="group" aria-label="Filter by tag">
		<button class="chip" class:on={!activeTag} onclick={() => (activeTag = null)}>All</button>
		{#each primaryShown as t (t)}
			<button class="chip" class:on={activeTag === t} onclick={() => (activeTag = activeTag === t ? null : t)}>{t}</button>
		{/each}
		{#if otherTags.length}
			<button class="chip more" aria-expanded={showMore || otherTags.includes(activeTag)} onclick={() => (showMore = !showMore)}>
				{showMore || otherTags.includes(activeTag) ? 'Less ▴' : `More ▾`}
			</button>
			{#if showMore || otherTags.includes(activeTag)}
				{#each otherTags as t (t)}
					<button class="chip" class:on={activeTag === t} onclick={() => (activeTag = activeTag === t ? null : t)}>{t}</button>
				{/each}
			{/if}
		{/if}
	</div>
{/if}

{#each data.polls as p (p.id)}
	<a class="poll-banner" href="/polls/{p.id}">Poll in {p.club_name}: {p.title}. Have your say</a>
{/each}

{#if deck.length}
	<div class="view-toggle" role="group" aria-label="View">
		<button class:on={view === 'cards'} aria-pressed={view === 'cards'} onclick={() => setView('cards')}>Cards</button>
		<button class:on={view === 'list'} aria-pressed={view === 'list'} onclick={() => setView('list')}>List</button>
	</div>
{/if}

{#if view === 'list' && deck.length}
	<section class="list-view">
		<p class="left muted small">{visible.length} to go{history.length ? ' · ' : ''}{#if history.length}<button class="linklike" onclick={undo}>Undo last</button>{/if}</p>
		{#each months as m (m.label)}
			<h2 class="month">{m.label}</h2>
			<ul class="rows">
				{#each m.items as e (e.id)}
					<li class="row" style:--h={hue(e.title)}>
						<a class="row-main" href="/events/{e.id}">
							<span class="thumb" class:has-image={e.image} style:background-image={bg(e.image)} aria-hidden="true"></span>
							<span class="row-text">
								<strong>{e.title}</strong>
								<span class="muted small">{dateText(e, data.today)}{e.location ? ' · ' + e.location.split(',')[0] : ''}</span>
								{#if flags(e, data.today).length}
									<span class="flags">{#each flags(e, data.today) as f, i (i)}<span class="flag" class:urgent={f.urgent} class:good={f.good}>{f.text}</span>{/each}</span>
								{/if}
								{#if e.interested.length}<span class="muted small">{e.interested.length} keen</span>{/if}
							</span>
						</a>
						<span class="row-btns">
							<button class="mini pass" onclick={() => decide(e, -1)} aria-label="Not interested in {e.title}">✕</button>
							<button class="mini keen" onclick={() => decide(e, 1)} aria-label="Interested in {e.title}">✓</button>
						</span>
					</li>
				{/each}
			</ul>
		{/each}
	</section>
{:else if top}
	<p class="left muted small">{visible.length} to go</p>
	<div class="deck">
		{#if next}
			{#key next.id}
				<article class="card behind" style:--h={hue(next.title)} aria-hidden="true">
					<div class="banner" class:has-image={next.image} style:background-image={bg(next.image)}></div>
				</article>
			{/key}
		{/if}
		{#key top.id}
			<article
				class="card top"
				class:dragging
				style:--h={hue(top.title)}
				style:transform="translateX({shift}) rotate({tilt}deg)"
				onpointerdown={down}
				onpointermove={move}
				onpointerup={up}
				onpointercancel={up}
			>
				<div class="banner" class:has-image={top.image} style:background-image={bg(top.image)}>
					<span class="pill">{whenPill(top, data.today)}</span>
					<span class="banner-date">{dateText(top, data.today)}</span>
				</div>
				<div class="card-body">
					<h2>{top.title}</h2>
					{#if top.location}<p class="loc">{top.location}</p>{/if}
					{#if flags(top, data.today).length}
						<p class="flags">{#each flags(top, data.today) as f, i (i)}<span class="flag" class:urgent={f.urgent} class:good={f.good}>{f.text}</span>{/each}</p>
					{/if}
					{#if top.description}<p class="desc clamp">{top.description}</p>{/if}
					{#if top.tags.length}
						<p class="tags">{#each top.tags as t (t)}<span class="tag">{t}</span>{/each}</p>
					{/if}
					<div class="card-foot">
						<Avatars people={top.interested} max={4} />
						<a class="more-link" href="/events/{top.id}">Details</a>
					</div>
					<p class="muted small">Added by {top.creator_name}</p>
				</div>
				<span class="stamp keen" style:opacity={keenOpacity}>Interested</span>
				<span class="stamp pass" style:opacity={passOpacity}>Pass</span>
			</article>
		{/key}
	</div>

	<div class="actions">
		<button class="round pass" onclick={() => commit(-1)} aria-label="Not interested">
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
			<span>Not interested</span>
		</button>
		<button class="round later" onclick={later} disabled={deck.length < 2} aria-label="I'll come back to it">
			<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg>
			<span>Later</span>
		</button>
		<button class="round undo" onclick={undo} disabled={!history.length} aria-label="Undo last swipe">
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -4)" /></svg>
			<span>Undo</span>
		</button>
		<button class="round keen" onclick={() => commit(1)} aria-label="Interested">
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
			<span>Interested</span>
		</button>
	</div>
{:else}
	<section class="empty">
		<h2>{deck.length ? 'Nothing under that tag' : "You're all caught up"}</h2>
		<p class="muted">
			{deck.length
				? 'Clear the filter to see the rest.'
				: 'No more events to swipe on. Add one you fancy and the others will see it.'}
		</p>
		<p class="row-btns">
			<a class="btn primary" href="/events/new">Add an event</a>
			<a class="btn" href="/plans">See your plans</a>
			{#if history.length}<button class="btn ghost" onclick={undo}>Undo last swipe</button>{/if}
			<a class="btn ghost" href="/passed">Events you passed on</a>
		</p>
	</section>
{/if}

{#if failure}<p class="error center" role="alert">{failure}</p>{/if}

{#if sheet}
	<div class="sheet" role="dialog" aria-label="How keen are you?">
		<p class="sheet-title">You're in for <strong>{sheet.event.title}</strong>. How keen?</p>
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

{#if toast}
	<div class="toast" role="status">
		<span>{toast.text}</span>
		<a href={toast.href}>Open group</a>
	</div>
{/if}
