<script>
	import { enhance } from '$app/forms';
	let { data, form } = $props();
	let busy = $state(false);
</script>

<svelte:head><title>Invites · New poll</title></svelte:head>

<a class="back" href="/clubs/{data.club.id}">← {data.club.name}</a>
<h1>New poll</h1>
<p class="muted">Put a few options up. You'll get a link to paste into your chat, and anyone with it can vote.</p>

<form
	method="POST"
	enctype="multipart/form-data"
	class="stack-form"
	use:enhance={() => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
		};
	}}
>
	<label><span>What are you deciding?</span><input name="title" maxlength="80" placeholder="e.g. February movie" value={form?.title ?? ''} required /></label>
	<label><span>A line about it (optional)</span><input name="description" maxlength="300" value={form?.description ?? ''} /></label>
	<label><span>Votes close (optional)</span><input name="closes_at" type="date" min={data.today} value={form?.closes_at ?? ''} /></label>

	<h2>Options</h2>
	{#each Array(data.slots) as _, i (i)}
		<fieldset class="prices">
			<legend>Option {i + 1}{i > 1 ? ' (optional)' : ''}</legend>
			<label><span>Name</span><input name="title_{i}" maxlength="80" value={form?.drafts?.[i]?.title ?? ''} required={i < 2} /></label>
			<details open={!!(form?.drafts?.[i]?.link || form?.drafts?.[i]?.note || form?.drafts?.[i]?.image_url)}>
				<summary>Link, note, picture</summary>
				<label><span>Link</span><input name="link_{i}" type="url" inputmode="url" placeholder="https://" value={form?.drafts?.[i]?.link ?? ''} /></label>
				<label><span>Note</span><input name="note_{i}" maxlength="300" value={form?.drafts?.[i]?.note ?? ''} /></label>
				<label><span>Picture</span><input name="image_{i}" type="file" accept="image/*" /></label>
				<label><span>or a picture link</span><input name="image_url_{i}" type="url" inputmode="url" placeholder="https://" value={form?.drafts?.[i]?.image_url ?? ''} /></label>
			</details>
		</fieldset>
	{/each}
	<p class="hint">Anyone voting can add more options (a few each).</p>
	{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
	<button class="btn primary" disabled={busy}>{busy ? 'Making it…' : 'Start the poll'}</button>
</form>
