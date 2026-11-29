<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children: Snippet;
    gap?: number;
  }

  let { children, gap = 16 }: Props = $props();
</script>

<main class="page">
  <div class="screen" style:--screen-gap={`${gap}px`}>
    {@render children()}
  </div>
</main>

<style>
  .page {
    min-height: 100dvh;
    background: var(--colour-page);
    color: var(--colour-ink);
    font-family: var(--font-body);
  }

  .screen {
    width: 100%;
    max-width: 390px;
    min-height: 100dvh;
    margin: 0 auto;
    padding: var(--spacing-20) 15px;
    display: flex;
    flex-direction: column;
    gap: var(--screen-gap);
    /* A visible scrollbar would eat into the 360px board when the frame has a fixed height. */
    scrollbar-width: none;
  }

  .screen::-webkit-scrollbar {
    display: none;
  }

  @media (min-width: 700px) {
    .page {
      display: flex;
      justify-content: center;
      align-items: center;
      padding: var(--spacing-24);
      background: var(--colour-board);
    }

    .screen {
      width: 394px;
      max-width: none;
      height: 848px;
      min-height: 0;
      margin: 0;
      overflow-y: auto;
      background: var(--colour-page);
      border: 2px solid var(--colour-ink);
      border-radius: var(--radius-phone);
      box-shadow: var(--shadow-phone);
    }
  }
</style>
