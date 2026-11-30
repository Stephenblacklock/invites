<script>
	import { enhance } from '$app/forms';
	let { data, form } = $props();
	let busy = $state(false);
</script>

<svelte:head><title>Invites · Sign in</title></svelte:head>

<main class="center-page">
	<div class="brand-mark" aria-hidden="true">
		<img src="/icon.svg" alt="" width="72" height="72" />
	</div>
	<h1>Invites</h1>
	<p class="muted">Swipe on events. See who else is keen.</p>

	{#if data.firstRun}
		<p class="muted">Nobody has an account yet. Create yours: you'll be the admin.</p>
		<form method="POST" action="?/first" class="stack-form">
			<label><span>Your name</span><input name="name" maxlength="30" value={form?.identifier ?? ''} required /></label>
			<label><span>Password</span><input type="password" name="password" autocomplete="new-password" minlength="8" required /></label>
			{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
			<button class="btn primary">Create account</button>
		</form>
	{:else}
	<form
		method="POST"
		action="?/signin"
		class="stack-form"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update({ reset: false });
				busy = false;
			};
		}}
	>
		<label>
			<span>Name or email</span>
			<input name="identifier" autocomplete="username" autocapitalize="none" value={form?.identifier ?? ''} required />
		</label>
		<label>
			<span>Password</span>
			<input type="password" name="password" autocomplete="current-password" required />
		</label>
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
		<button class="btn primary" disabled={busy}>{busy ? 'Checking…' : 'Sign in'}</button>
		{#if data.canEmailLink}
			<button class="btn ghost" formaction="?/link" formnovalidate>Email me a sign-in link instead</button>
			{#if form?.sent}<p class="hint" role="status">{form.sent}</p>{:else}<p class="hint">Type your name or email above first.</p>{/if}
		{/if}
	</form>
	<p class="hint">New here? Ask Stephen for an invite link.</p>
	{/if}
</main>
