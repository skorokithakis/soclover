<script lang="ts">
  import type { Rotation, SlotIndex } from "../rules";
  import WordCard, { type CardEdge, type CardWords } from "./WordCard.svelte";

  interface Holder {
    name: string;
    colourIndex: number;
  }

  interface Props {
    slotIndex: SlotIndex;
    words: CardWords | null;
    turn?: Rotation;
    /** The screen's rotation around the card, so the hard shadow can stay at the screen's bottom right. */
    shadowRotation?: number;
    outerEdges?: readonly CardEdge[];
    showTick?: boolean;
    showCross?: boolean;
    holder?: Holder;
    dragging?: boolean;
    /** Fixed slots stay out of the drop targets, because the first check has locked them. */
    dropTarget?: boolean;
    onpointerdown?: (event: PointerEvent) => void;
  }

  let {
    slotIndex,
    words,
    turn = 0,
    shadowRotation = 0,
    outerEdges = ["top", "right", "bottom", "left"],
    showTick = false,
    showCross = false,
    holder,
    dragging = false,
    dropTarget = false,
    onpointerdown,
  }: Props = $props();

  const holderProps = $derived(
    holder === undefined
      ? {}
      : { nameTag: holder.name, holderColourIndex: holder.colourIndex },
  );
</script>

<div class="slot" data-drop-slot={dropTarget ? slotIndex : undefined}>
  {#if words === null}
    <div class="empty">
      <!-- The board turns as a whole, so the label turns back by the same angle to stay the right way up, like the tick and cross marks on cards. Only the text turns because the dashed box is square and looks the same at any angle. -->
      <span
        class="empty-label"
        style:transform={`rotate(${-shadowRotation}deg)`}
      >
        Empty
      </span>
    </div>
  {:else}
    <WordCard
      {words}
      {turn}
      {shadowRotation}
      {outerEdges}
      {showTick}
      {showCross}
      {dragging}
      {onpointerdown}
      {...holderProps}
    />
  {/if}
</div>

<style>
  .slot {
    display: grid;
    min-width: 0;
    min-height: 0;
  }

  .empty {
    width: 100%;
    height: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
    padding: calc(var(--board-size, 360px) * 12 / 360);
    background: rgba(14, 59, 39, 0.08);
    border: 2px dashed var(--colour-disabled-border);
    border-radius: calc(var(--board-size, 360px) * 14 / 360);
    color: var(--colour-ink-secondary);
    font-size: calc(var(--board-size, 360px) * 12 / 360);
    font-weight: 600;
    text-align: center;
  }

  /* This matches the board's turn animation, so the label stays upright during the turn instead of tipping over and jumping back at the end. */
  .empty-label {
    display: inline-block;
    transition: transform 250ms ease;
  }

  @media (prefers-reduced-motion: reduce) {
    .empty-label {
      transition: none;
    }
  }
</style>
