<script lang="ts">
  import type { Snippet } from "svelte";

  type ButtonVariant = "primary" | "secondary" | "quiet";
  type ButtonSize = "regular" | "compact";

  interface Props {
    variant?: ButtonVariant;
    size?: ButtonSize;
    type?: "button" | "submit" | "reset";
    disabled?: boolean;
    onclick?: (event: MouseEvent) => void;
    children: Snippet;
  }

  let {
    variant = "secondary",
    size = "regular",
    type = "button",
    disabled = false,
    onclick,
    children,
  }: Props = $props();
</script>

<button
  class="button"
  class:primary={variant === "primary"}
  class:compact={size === "compact"}
  class:quiet={variant === "quiet"}
  {type}
  {disabled}
  {onclick}
>
  {@render children()}
</button>

<style>
  .button {
    flex: none;
    height: 54px;
    display: flex;
    justify-content: center;
    align-items: center;
    gap: var(--spacing-10);
    padding: 0 var(--spacing-20);
    background: var(--colour-surface);
    color: var(--colour-ink);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-button);
    box-shadow: var(--shadow-button);
    font-family: var(--font-display);
    font-size: 18px;
    font-weight: 800;
    cursor: pointer;
  }

  .button.primary {
    background: var(--colour-primary);
    box-shadow: var(--shadow-button-primary);
  }

  .button.compact {
    height: 46px;
    gap: var(--spacing-8);
    padding: 0 var(--spacing-14);
    border-radius: var(--radius-card);
    font-size: 15px;
  }

  .button:disabled {
    background: var(--colour-disabled-surface);
    color: var(--colour-disabled-ink);
    border-color: var(--colour-disabled-border);
    box-shadow: none;
    cursor: not-allowed;
  }

  /* A quiet action stays out of the way of the primary button that the screen centres on. */
  .button.quiet {
    width: auto;
    height: auto;
    padding: var(--spacing-6) var(--spacing-12);
    background: transparent;
    border: 0;
    box-shadow: none;
    color: var(--colour-ink-secondary);
    font-family: var(--font-body);
    font-size: 14px;
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .button.quiet:disabled {
    background: transparent;
    color: var(--colour-disabled-ink);
    text-decoration: none;
  }

  .button:focus-visible {
    outline: 3px solid var(--colour-yellow);
    outline-offset: 2px;
  }
</style>
