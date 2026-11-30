<script>
	let { data, form } = $props();
</script>

<svelte:head><title>Invites · Emails</title></svelte:head>

<main class="center-page">
	<div class="brand-mark" aria-hidden="true"><img src="/icon.svg" alt="" width="72" height="72" /></div>
	<h1>Invites</h1>
	{#if !data.name}
		<p class="error" role="alert">That link isn't valid any more.</p>
	{:else if form?.done}
		<p class="muted">Done. {form.done === 'all' ? 'No more emails' : form.done === 'daily' ? 'No more daily notes' : 'No more weekly roundups'} for {data.name}. You can change this any time in Settings.</p>
	{:else}
		<p class="muted">Emails for {data.name}</p>
		<form method="POST" class="stack-form">
			<button class="btn primary" name="which" value="all">Stop all emails</button>
			{#if data.daily}<button class="btn" name="which" value="daily">Just stop the daily note</button>{/if}
			{#if data.weekly}<button class="btn" name="which" value="weekly">Just stop the weekly roundup</button>{/if}
		</form>
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
	{/if}
</main>
