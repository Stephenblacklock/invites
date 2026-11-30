<script>
	let { data, form } = $props();
</script>

<svelte:head><title>Invites · Set up your account</title></svelte:head>

<main class="center-page">
	<div class="brand-mark" aria-hidden="true"><img src="/icon.svg" alt="" width="72" height="72" /></div>
	<h1>Hi {data.name}</h1>
	<p class="muted">Pick a password so you can sign in on any device. Your name works as your username.</p>
	<form method="POST" class="stack-form">
		<label>
			<span>Password</span>
			<input type="password" name="password" autocomplete="new-password" minlength="8" required />
		</label>
		<label>
			<span>Again</span>
			<input type="password" name="confirm" autocomplete="new-password" minlength="8" required />
		</label>
		<label>
			<span>Email <small class="muted">(optional)</small></span>
			<input type="email" name="email" autocomplete="email" value={form?.email ?? ''} />
		</label>
		<p class="hint">With an email you get a weekly roundup and a short daily note when things happen, and can reset your own sign-in.</p>
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
		<button class="btn primary">Save and continue</button>
	</form>
</main>
