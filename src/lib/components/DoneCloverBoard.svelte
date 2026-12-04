<script lang="ts">
  import { leafAtTop, turnBoardTowardLeaf } from "../boardRotation";
  import {
    check,
    type Card,
    type CardIndex,
    type Cards,
    type Clues,
    type Guess,
    type Rotation,
    type SlotIndex,
  } from "../rules";
  import CardSlot from "./CardSlot.svelte";
  import CloverBoard from "./CloverBoard.svelte";
  import ClueLeaf from "./ClueLeaf.svelte";
  import WordCard, { type CardEdge, type CardWords } from "./WordCard.svelte";

  interface Props {
    cards: Cards | null;
    guess: Guess | null;
    clues: Clues | null;
    /** Degrees of rotation for the whole board, accumulated so a turn always continues in the same direction. */
    rotation: number;
    showingAnswer: boolean;
    /** Receives the new angle when a leaf is tapped to come to the top. */
    onturn: (degrees: number) => void;
  }

  let { cards, guess, clues, rotation, showingAnswer, onturn }: Props =
    $props();

  const SLOT_INDICES: readonly SlotIndex[] = [0, 1, 2, 3];
  const ALL_EDGES: readonly CardEdge[] = ["top", "right", "bottom", "left"];

  // The slot order is the reading order of the answer cards, so the indexes line up with cards 0 to 3. The two edges that face outside the clover carry the strong words on that card.
  const OUTER_EDGES_BY_SLOT: readonly CardEdge[][] = [
    ["top", "left"],
    ["top", "right"],
    ["bottom", "left"],
    ["bottom", "right"],
  ];

  // A finished clover shows this board on the guess screen and in the recap sheet on the results screen. It takes the board's angle and the answer toggle as props rather than keeping them, because on the guess screen the angle outlives the moment a clover ends and a new clover must start upright in the same update, which only the screen can arrange.
  const currentLeaf = $derived(leafAtTop(rotation));
  // The finished clover shows its final placement, which may have changed since the first check, so the marks are computed again from that placement instead of being read from the fixed and tried lists.
  const checkedSlots = $derived(guess === null ? [] : check(guess));
  const crossSlots = $derived(
    SLOT_INDICES.filter((slotIndex) => !checkedSlots.includes(slotIndex)),
  );

  function wordsForCard(card: Card): CardWords {
    return { top: card[0], right: card[1], bottom: card[2], left: card[3] };
  }

  function clueFor(leafIndex: number): string {
    return clues?.[leafIndex] ?? "";
  }

  // The card turns and the board may turn too, so the strong words are the ones that end up on the two outer edges of the slot.
  function edgesForSlot(slotIndex: SlotIndex, turn: Rotation): CardEdge[] {
    const turnSteps = turn / 90;
    return OUTER_EDGES_BY_SLOT[slotIndex].map((edge) => {
      const edgeIndex = ALL_EDGES.indexOf(edge);
      return ALL_EDGES[(edgeIndex - turnSteps + 4) % 4];
    });
  }

  // Tapping a leaf turns the board the short way, so the tapped clue comes to the top.
  function showLeaf(leafIndex: number): void {
    onturn(turnBoardTowardLeaf(rotation, leafIndex));
  }
</script>

<div class="board-row">
  <CloverBoard {rotation}>
    {#snippet slots()}
      {#each SLOT_INDICES as slotIndex (slotIndex)}
        {@const cardIndex = showingAnswer
          ? slotIndex
          : (guess?.slots[slotIndex] ?? null)}
        {@const card =
          cards === null || cardIndex === null ? null : cards[cardIndex]}
        {@const turn =
          showingAnswer || cardIndex === null || guess === null
            ? 0
            : guess.rotations[cardIndex]}
        <!-- The slot list is keyed by slot, so without this key a card that replaces another in a slot would reuse the WordCard of the card that left it, and that WordCard would animate from the old card's turn to the new card's turn. A new WordCard for each card starts at its own turn without a transition. -->
        {#key cardIndex}
          <CardSlot
            {slotIndex}
            words={card === null ? null : wordsForCard(card)}
            {turn}
            shadowRotation={rotation}
            outerEdges={showingAnswer
              ? OUTER_EDGES_BY_SLOT[slotIndex]
              : edgesForSlot(slotIndex, turn)}
            showTick={!showingAnswer && checkedSlots.includes(slotIndex)}
            showCross={!showingAnswer && crossSlots.includes(slotIndex)}
          />
        {/key}
      {/each}
    {/snippet}

    {#snippet topLeaf()}
      <ClueLeaf
        edge="top"
        state={clueFor(0) === "" ? "empty" : "text"}
        text={clueFor(0) === "" ? "Clue 1" : clueFor(0)}
        onclick={currentLeaf === 0 ? undefined : () => showLeaf(0)}
      />
    {/snippet}
    {#snippet rightLeaf()}
      <ClueLeaf
        edge="right"
        state={clueFor(1) === "" ? "empty" : "text"}
        text={clueFor(1) === "" ? "Clue 2" : clueFor(1)}
        onclick={currentLeaf === 1 ? undefined : () => showLeaf(1)}
      />
    {/snippet}
    {#snippet bottomLeaf()}
      <ClueLeaf
        edge="bottom"
        state={clueFor(2) === "" ? "empty" : "text"}
        text={clueFor(2) === "" ? "Clue 3" : clueFor(2)}
        onclick={currentLeaf === 2 ? undefined : () => showLeaf(2)}
      />
    {/snippet}
    {#snippet leftLeaf()}
      <ClueLeaf
        edge="left"
        state={clueFor(3) === "" ? "empty" : "text"}
        text={clueFor(3) === "" ? "Clue 4" : clueFor(3)}
        onclick={currentLeaf === 3 ? undefined : () => showLeaf(3)}
      />
    {/snippet}
  </CloverBoard>
</div>

<style>
  .board-row {
    display: flex;
    justify-content: center;
  }
</style>
