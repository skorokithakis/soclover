<script lang="ts">
  import Button from "./Button.svelte";

  interface Props {
    /** Reads the room's saved records again, and reports whether that settled them. */
    onretry: () => Promise<boolean>;
  }

  let { onretry }: Props = $props();

  let busy = $state(false);
  let retryFailed = $state(false);

  async function retry(): Promise<void> {
    busy = true;
    try {
      retryFailed = !(await onretry());
    } finally {
      busy = false;
    }
  }
</script>

<div class="notice" role="status">
  <p>
    {#if retryFailed}
      The last save is not confirmed. Retry could not reach the room.
    {:else}
      The last save is not confirmed. Retry reloads the room.
    {/if}
  </p>
  <Button variant="secondary" size="compact" disabled={busy} onclick={retry}>
    Retry
  </Button>
</div>

<style>
  .notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--spacing-10) var(--spacing-12);
    padding: var(--spacing-10) var(--spacing-14);
    background: var(--colour-yellow);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-card);
  }

  .notice p {
    flex: 1 1 180px;
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    line-height: 1.3;
  }
</style>
