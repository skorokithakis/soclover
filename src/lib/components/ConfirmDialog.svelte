<script lang="ts">
  import Button from "./Button.svelte";

  interface Props {
    title: string;
    message?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    onconfirm: () => void;
    oncancel: () => void;
  }

  let {
    title,
    message,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    onconfirm,
    oncancel,
  }: Props = $props();

  const titleId = $props.id();
  let dialog: HTMLDialogElement;

  // A native dialog in the top layer gives this component the browser's Escape handling, focus movement and backdrop, which a plain fixed overlay would have to reproduce and would get subtly wrong on phones.
  $effect(() => {
    dialog.showModal();
    return () => {
      dialog.close();
    };
  });

  function handleCancel(event: Event): void {
    // The parent owns the open state, so it decides whether a cancel actually closes the dialog.
    event.preventDefault();
    oncancel();
  }

  function handleClick(event: MouseEvent): void {
    // A tap on the backdrop reaches the dialog element itself; taps on the panel reach the panel or one of its children.
    if (event.target === dialog) {
      oncancel();
    }
  }
</script>

<dialog
  bind:this={dialog}
  class="dialog"
  aria-labelledby={titleId}
  oncancel={handleCancel}
  onclick={handleClick}
>
  <div class="panel">
    <h2 id={titleId}>{title}</h2>
    {#if message}
      <p>{message}</p>
    {/if}

    <div class="actions">
      <Button variant="primary" onclick={onconfirm}>{confirmLabel}</Button>
      <Button variant="quiet" onclick={oncancel}>{cancelLabel}</Button>
    </div>
  </div>
</dialog>

<style>
  .dialog {
    width: calc(100% - 40px);
    max-width: 340px;
    margin: auto;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--colour-ink);
  }

  .dialog::backdrop {
    background: rgba(14, 59, 39, 0.45);
  }

  .panel {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-14);
    padding: var(--spacing-20);
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: 20px;
    box-shadow: 4px 4px 0 var(--colour-ink);
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 22px;
    font-weight: 800;
    line-height: 1.15;
  }

  p {
    margin: 0;
    color: var(--colour-ink-secondary);
    font-size: 15px;
    line-height: 1.35;
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-6);
  }
</style>
