<script>
	import '../app.css';
	import { page } from '$app/state';
	import { hue } from '#lib/format.js';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { browser } from '$app/environment';

	let { data, children } = $props();
	const path = $derived(page.url.pathname);
	// no email yet: ask once each time they open the app (this browser session), never blocking
	let asked = $state(browser && sessionStorage.getItem('email_prompt') === '1');
	let emailErr = $state('');
	const askEmail = $derived(!!data.person && !data.person.has_email && !asked && path !== '/account/setup');
	function later() {
		asked = true;
		try { sessionStorage.setItem('email_prompt', '1'); } catch { /* private mode */ }
	}
	const isActive = (href) => (href === '/' ? path === '/' : path.startsWith(href));
</script>

<div class="shell" class:has-nav={!!data.person}>
	{#if data.person}
		<header class="topbar">
			<a class="wordmark" href="/">Invites</a>
			<a class="whoami" href="/settings" title="Settings">
				<span class="avatar sm" style:--h={hue(data.person.name)} aria-hidden="true">{data.person.name[0].toUpperCase()}</span>
				{data.person.name}
			</a>
		</header>
	{/if}

	{#if askEmail}
		<div class="modal-back" role="presentation">
			<div class="modal panel" role="dialog" aria-modal="true" aria-labelledby="email-h">
				<h2 id="email-h">Add your email?</h2>
				<p class="muted">Get a weekly roundup of new events and a short note on days when something happens. It also lets you reset your own sign-in. You can turn each off in Settings.</p>
				<form
					method="POST"
					action="/settings?/email"
					class="stack-form"
					use:enhance={() => async ({ result }) => {
						if (result.type === 'success') await invalidateAll();
						else emailErr = result.data?.error ?? 'Something went wrong.';
					}}
				>
					<input type="email" name="email" autocomplete="email" placeholder="you@example.com" required />
					{#if emailErr}<p class="error" role="alert">{emailErr}</p>{/if}
					<button class="btn primary">Save email</button>
				</form>
				<button type="button" class="btn ghost" onclick={later}>Not now</button>
			</div>
		</div>
	{/if}

	<div class="content">
		{@render children()}
	</div>

	{#if data.person}
		<nav class="tabbar" aria-label="Main">
			<a href="/" class:active={isActive('/')} aria-current={path === '/' ? 'page' : undefined}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-4.6-9.3-9A5.3 5.3 0 0 1 12 6.2 5.3 5.3 0 0 1 21.3 12C19 16.4 12 21 12 21z"/></svg>
				Swipe
			</a>
			<a href="/plans" class:active={isActive('/plans')} aria-current={isActive('/plans') ? 'page' : undefined}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>
				Plans
			</a>
			<a href="/clubs" class:active={isActive('/clubs')} aria-current={isActive('/clubs') ? 'page' : undefined}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="9" r="3.2"/><circle cx="17" cy="10" r="2.5"/><path d="M3.5 19c.5-3.2 2.7-5 5.5-5s5 1.8 5.5 5M15 15c3 0 4.8 1.4 5.5 4"/></svg>
				Clubs
			</a>
			<a href="/events/new" class:active={isActive('/events/new')} aria-current={isActive('/events/new') ? 'page' : undefined}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 8v8M8 12h8"/></svg>
				Add
			</a>
		</nav>
	{/if}
</div>
