<script lang="ts">
  import type { Snippet } from "svelte";

  type BannerTone = "notice" | "success" | "plain";

  interface Props {
    tone?: BannerTone;
    children: Snippet;
  }

  let { tone = "notice", children }: Props = $props();
</script>

<div class="banner">
  {#if tone === "success"}
    <div class="tick" aria-hidden="true">
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--colour-white)"
        stroke-width="4"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M4 12.5l5.5 5.5L20 6.5"></path>
      </svg>
    </div>
  {:else if tone === "notice"}
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--colour-ink)"
      stroke-width="2.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="M4 9h3l5-4v14l-5-4H4z"></path>
      <path d="M16 9l5 6"></path>
      <path d="M21 9l-5 6"></path>
    </svg>
  {/if}

  <div class="message">{@render children()}</div>
</div>

<style>
  .banner {
    display: flex;
    align-items: center;
    gap: var(--spacing-12);
    padding: var(--spacing-10) var(--spacing-14);
    background: var(--colour-yellow);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-card);
    font-size: 15px;
    font-weight: 600;
    line-height: 1.3;
  }

  .tick {
    width: 28px;
    height: 28px;
    flex: none;
    display: flex;
    justify-content: center;
    align-items: center;
    background: var(--colour-success);
    border: 2px solid var(--colour-ink);
    border-radius: 50%;
  }

  .message {
    min-width: 0;
  }
</style>
