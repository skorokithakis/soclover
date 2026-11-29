<script lang="ts">
  import CloverMark from "./CloverMark.svelte";
  import { colourForPlayerIndex } from "./playerColours";

  type CardEdge = "top" | "right" | "bottom" | "left";
  type CardTurn = 0 | 90 | 180 | 270;

  interface CardWords {
    top: string;
    right: string;
    bottom: string;
    left: string;
  }

  interface BaseProps {
    words: CardWords;
    /** Degrees of decorative tilt, independent of the quarter turn. */
    tilt?: number;
    /** The clockwise quarter turn of the whole card, including its words. */
    turn?: CardTurn;
    /** Explicit size in pixels; otherwise the card takes its container's size. */
    size?: number;
    /** The edges that face away from the clover and carry the words being clued. */
    outerEdges?: CardEdge[];
    showTick?: boolean;
  }

  // A tag always needs its holder's colour index, so the two cannot be supplied separately by mistake.
  type Props = BaseProps &
    (
      | { nameTag: string; holderColourIndex: number }
      | { nameTag?: undefined; holderColourIndex?: undefined }
    );

  let {
    words,
    tilt = 0,
    turn = 0,
    size,
    outerEdges = ["top", "right", "bottom", "left"],
    nameTag,
    holderColourIndex,
    showTick = false,
  }: Props = $props();

  // The edge order follows a clockwise walk around the card so each word reads outwards.
  const edges = [
    { name: "top", rotation: 0 },
    { name: "right", rotation: 90 },
    { name: "bottom", rotation: 180 },
    { name: "left", rotation: 270 },
  ] as const satisfies ReadonlyArray<{ name: CardEdge; rotation: number }>;

  const cardSize = $derived(size === undefined ? undefined : `${size}px`);
  // 108px and 118px both use 12px words in the reference; smaller explicit cards scale down from there.
  const cardFontSize = $derived(
    size === undefined ? undefined : `min(12px, ${(size * 12) / 108}px)`,
  );
  const tagColour = $derived(
    holderColourIndex === undefined
      ? undefined
      : colourForPlayerIndex(holderColourIndex),
  );

  let animatedTurn = $state(0);
  let previousTurn: CardTurn = 0;

  // A pre-effect updates the angle before the DOM, so a freshly mounted card does not animate from zero.
  $effect.pre(() => {
    if (turn === previousTurn) {
      return;
    }

    // CSS interpolates the numeric angle, so a direct 270 to 0 change would spin backwards. Adding the clockwise step keeps every turn clockwise.
    animatedTurn += (turn - previousTurn + 360) % 360;
    previousTurn = turn;
  });
</script>

<div
  class="word-card"
  style:--word-card-size={cardSize}
  style:--word-card-font-size={cardFontSize}
  style:transform={`rotate(${animatedTurn + tilt}deg)`}
>
  {#each edges as edge (edge.name)}
    <div
      class="edge"
      class:outer={outerEdges.includes(edge.name)}
      class:long={Array.from(words[edge.name]).length > 8}
      style:transform={`rotate(${edge.rotation}deg)`}
    >
      {words[edge.name]}
    </div>
  {/each}

  <div class="clover">
    <CloverMark
      size="calc(var(--word-card-font-size, 12px) * 20 / 12)"
      colour="var(--colour-clover)"
    />
  </div>

  {#if nameTag}
    <div class="name-tag" style:background={tagColour}>{nameTag}</div>
  {/if}

  {#if showTick}
    <div class="tick" aria-hidden="true">
      <svg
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
  .word-card {
    position: relative;
    flex: none;
    width: var(--word-card-size, 118px);
    height: var(--word-card-size, 118px);
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: calc(var(--word-card-font-size, 12px) * 14 / 12);
    box-shadow: calc(var(--word-card-font-size, 12px) * 3 / 12)
      calc(var(--word-card-font-size, 12px) * 3 / 12) 0 var(--colour-ink);
    transition: transform 250ms ease;
  }

  @media (prefers-reduced-motion: reduce) {
    .word-card {
      transition: none;
    }
  }

  .edge {
    position: absolute;
    inset: 0;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding-top: calc(var(--word-card-font-size, 12px) * 7 / 12);
    color: var(--colour-ink-muted);
    font-family: var(--font-display);
    font-size: var(--word-card-font-size, 12px);
    font-weight: 800;
    line-height: 1;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .edge.outer {
    color: var(--colour-ink);
  }

  /* Nine-letter words reach the corners on the smallest cards. A slightly smaller, tighter face keeps them clear of the neighbouring edges without changing shorter reference words. */
  .edge.long {
    font-size: calc(var(--word-card-font-size, 12px) * 0.9);
    letter-spacing: 0.01em;
  }

  .clover {
    position: absolute;
    inset: 0;
    display: flex;
    justify-content: center;
    align-items: center;
  }

  .name-tag {
    position: absolute;
    top: calc(var(--word-card-font-size, 12px) * -12 / 12);
    left: calc(var(--word-card-font-size, 12px) * 8 / 12);
    padding: 1px calc(var(--word-card-font-size, 12px) * 8 / 12);
    background: var(--colour-lilac);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-pill);
    color: var(--colour-ink);
    font-size: calc(var(--word-card-font-size, 12px) * 11 / 12);
    font-weight: 700;
    line-height: 1.2;
    white-space: nowrap;
  }

  .tick {
    position: absolute;
    top: calc(var(--word-card-font-size, 12px) * -9 / 12);
    right: calc(var(--word-card-font-size, 12px) * -9 / 12);
    width: calc(var(--word-card-font-size, 12px) * 28 / 12);
    height: calc(var(--word-card-font-size, 12px) * 28 / 12);
    display: flex;
    justify-content: center;
    align-items: center;
    background: var(--colour-success);
    border: 2px solid var(--colour-ink);
    border-radius: 50%;
  }

  .tick svg {
    width: calc(var(--word-card-font-size, 12px) * 14 / 12);
    height: calc(var(--word-card-font-size, 12px) * 14 / 12);
  }
</style>
