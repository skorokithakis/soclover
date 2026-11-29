<script lang="ts">
  import { colourForPlayerIndex } from "./playerColours";

  interface Props {
    name: string;
    /** Zero-based player order, which stays the same for a whole game. */
    colourIndex: number;
    size?: number;
    showTick?: boolean;
  }

  let { name, colourIndex, size = 36, showTick = false }: Props = $props();

  const colour = $derived(colourForPlayerIndex(colourIndex));
  const initial = $derived(Array.from(name.trim())[0]?.toUpperCase() ?? "");
  const fontSize = $derived(Math.round(size * 0.44));
</script>

<div
  class="avatar"
  role="img"
  aria-label={name}
  style:--avatar-size={`${size}px`}
  style:background={colour}
  style:font-size={`${fontSize}px`}
>
  {initial}

  {#if showTick}
    <div class="tick" aria-hidden="true">
      <svg
        width="9"
        height="9"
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
  {/if}
</div>

<style>
  .avatar {
    position: relative;
    width: var(--avatar-size);
    height: var(--avatar-size);
    flex: none;
    display: flex;
    justify-content: center;
    align-items: center;
    border: 2px solid var(--colour-ink);
    border-radius: 50%;
    color: var(--colour-ink);
    font-family: var(--font-display);
    font-weight: 800;
    line-height: 1;
  }

  .tick {
    position: absolute;
    right: -6px;
    bottom: -4px;
    width: 18px;
    height: 18px;
    display: flex;
    justify-content: center;
    align-items: center;
    background: var(--colour-success);
    border: 2px solid var(--colour-ink);
    border-radius: 50%;
  }
</style>
