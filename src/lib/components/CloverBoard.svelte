<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    slots: Snippet;
    topLeaf?: Snippet;
    rightLeaf?: Snippet;
    bottomLeaf?: Snippet;
    leftLeaf?: Snippet;
    /** Degrees of rotation for the whole board, accumulated so a turn always continues in the same direction. */
    rotation?: number;
  }

  let {
    slots,
    topLeaf,
    rightLeaf,
    bottomLeaf,
    leftLeaf,
    rotation = 0,
  }: Props = $props();
</script>

<!--
  Leaves are bare grid cells: each screen supplies its own clue surface, which fills the cell.
  Rotating the whole board also rotates that content, so text on an edge keeps reading outwards.
-->
<div class="board" style:transform={`rotate(${rotation}deg)`}>
  <div></div>
  <div class="leaf">{@render topLeaf?.()}</div>
  <div></div>

  <div class="leaf">{@render leftLeaf?.()}</div>
  <div class="slots">{@render slots()}</div>
  <div class="leaf">{@render rightLeaf?.()}</div>

  <div></div>
  <div class="leaf">{@render bottomLeaf?.()}</div>
  <div></div>
</div>

<style>
  .board {
    /* The page frame leaves 15px of padding on each side, so this is the full content width below 390px. */
    --board-size: min(360px, calc(100vw - 30px));
    --word-card-size: calc(var(--board-size) * 118 / 360);
    --word-card-font-size: calc(var(--board-size) * 12 / 360);
    width: var(--board-size);
    height: var(--board-size);
    padding: calc(var(--board-size) * 8 / 360);
    background: var(--colour-board);
    border-radius: calc(var(--board-size) * 26 / 360);
    display: grid;
    grid-template-columns:
      calc(var(--board-size) * 44 / 360)
      1fr
      calc(var(--board-size) * 44 / 360);
    grid-template-rows:
      calc(var(--board-size) * 44 / 360)
      1fr
      calc(var(--board-size) * 44 / 360);
    gap: calc(var(--board-size) * 6 / 360);
    transition: transform 250ms ease;
  }

  .leaf {
    display: grid;
    min-width: 0;
    min-height: 0;
  }

  .slots {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: repeat(2, minmax(0, 1fr));
    gap: calc(var(--board-size) * 8 / 360);
    min-width: 0;
    min-height: 0;
  }

  @media (prefers-reduced-motion: reduce) {
    .board {
      transition: none;
    }
  }
</style>
