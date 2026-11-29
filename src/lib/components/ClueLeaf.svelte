<script lang="ts">
  import type { Snippet } from "svelte";

  type LeafEdge = "top" | "right" | "bottom" | "left";
  type ClueLeafState = "text" | "active" | "empty";

  interface Props {
    edge: LeafEdge;
    state?: ClueLeafState;
    text?: string;
    children?: Snippet;
  }

  let { edge, state = "text", text, children }: Props = $props();

  const edgeTurns: Record<LeafEdge, number> = {
    top: 0,
    right: 90,
    bottom: 180,
    left: 270,
  };

  const turn = $derived(edgeTurns[edge]);
  const isSide = $derived(edge === "left" || edge === "right");
</script>

<div
  class="leaf"
  class:active={state === "active"}
  class:empty={state === "empty"}
  class:side={isSide}
>
  <div class="content" style:transform={`rotate(${turn}deg)`}>
    {#if state === "empty"}
      <span class="placeholder">{text}</span>
    {:else if children}
      {@render children()}
    {:else}
      <span class="text">{text}</span>
    {/if}
  </div>
</div>

<style>
  .leaf {
    width: 100%;
    height: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
    min-width: 0;
    min-height: 0;
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: calc(var(--board-size, 360px) * 12 / 360);
  }

  .leaf.active {
    background: var(--colour-yellow);
    border-width: 3px;
  }

  .leaf.empty {
    background: transparent;
    border-color: var(--colour-disabled-border);
    border-style: dashed;
  }

  .content {
    width: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
    color: var(--colour-ink);
    font-family: var(--font-hand);
    font-size: calc(var(--board-size, 360px) * 25 / 360);
    line-height: 1;
    white-space: nowrap;
  }

  /* A side leaf is 44px wide and 244px tall, so its unrotated content needs the long dimension as its width. */
  .leaf.side .content {
    width: calc(var(--board-size, 360px) * 240 / 360);
  }

  .placeholder {
    color: var(--colour-ink-secondary);
    font-family: var(--font-body);
    font-size: calc(var(--board-size, 360px) * 13 / 360);
    font-weight: 600;
  }

  .content :global(input) {
    width: 100%;
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: center;
  }

  .content :global(input:focus-visible) {
    outline: 2px solid var(--colour-ink);
    outline-offset: 2px;
    border-radius: var(--spacing-6);
  }
</style>
