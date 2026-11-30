<script>
	let { data, form } = $props();
</script>

<svelte:head><title>Invites · Sign in</title></svelte:head>

<main class="center-page">
	<div class="brand-mark" aria-hidden="true"><img src="/icon.svg" alt="" width="72" height="72" /></div>
	<h1>Invites</h1>
	{#if data.name}
		<form method="POST" class="stack-form">
			<button class="btn primary">Continue as {data.name}</button>
		</form>
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
	{:else}
		<p class="error" role="alert">That link has expired or was already used.</p>
		<p><a class="btn" href="/login">Back to sign in</a></p>
	{/if}
</main>
