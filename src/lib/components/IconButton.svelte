<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    label: string;
    disabled?: boolean;
    onclick?: () => void;
    children: Snippet;
  }

  let { label, disabled = false, onclick, children }: Props = $props();
</script>

<button
  class="icon-button"
  type="button"
  aria-label={label}
  {disabled}
  {onclick}
>
  {@render children()}
</button>

<style>
  .icon-button {
    flex: none;
    width: 32px;
    height: 32px;
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 0;
    background: var(--colour-surface);
    color: var(--colour-ink);
    border: 2px solid var(--colour-ink);
    border-radius: 50%;
    cursor: pointer;
  }

  .icon-button:disabled {
    background: var(--colour-disabled-surface);
    color: var(--colour-disabled-ink);
    border-color: var(--colour-disabled-border);
    cursor: not-allowed;
  }

  .icon-button:focus-visible {
    outline: 3px solid var(--colour-yellow);
    outline-offset: 2px;
  }
</style>
