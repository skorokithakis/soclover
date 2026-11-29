<script lang="ts">
  import {
    advanceToGuessWhenAllLocked,
    lockClues,
    saveClues,
  } from "../actions";
  import Button from "../components/Button.svelte";
  import CloverBoard from "../components/CloverBoard.svelte";
  import ClueLeaf from "../components/ClueLeaf.svelte";
  import PageFrame from "../components/PageFrame.svelte";
  import PlayerAvatar from "../components/PlayerAvatar.svelte";
  import TopBar from "../components/TopBar.svelte";
  import WordCard from "../components/WordCard.svelte";
  import { room } from "../room.svelte";
  import {
    countFilledClues,
    MAX_CLUE_LENGTH,
    type Card,
    type Clues,
  } from "../rules";

  type LeafEdge = "top" | "right" | "bottom" | "left";
  type CardEdge = LeafEdge;

  interface CardWords {
    top: string;
    right: string;
    bottom: string;
    left: string;
  }

  const LEAF_EDGES: readonly LeafEdge[] = ["top", "right", "bottom", "left"];

  // The outer edges are the ones that face a leaf, and therefore the ones with the strong tint. The slot order is the reading order of the answer cards, so the indexes line up with cards 0 to 3.
  const OUTER_EDGES_BY_SLOT: readonly CardEdge[][] = [
    ["top", "left"],
    ["top", "right"],
    ["bottom", "left"],
    ["bottom", "right"],
  ];

  let boardRotation = $state(0);
  let draftClues = $state<Clues>(["", "", "", ""]);
  let busy = $state(false);
  let initializedPlayerId: string | null = null;

  const localPlayer = $derived(room.localPlayer);
  const cards = $derived(localPlayer?.cards ?? null);
  const answerCards = $derived(cards === null ? [] : cards.slice(0, 4));
  // The board turns counterclockwise, so the leaf order top, right, bottom, left matches the order of the clue writes.
  const currentLeaf = $derived((((-boardRotation / 90) % 4) + 4) % 4);
  const locked = $derived(localPlayer?.clues_locked ?? false);
  const filledCount = $derived(countFilledClues(draftClues));
  const lockedCount = $derived(
    room.players.filter((player) => player.clues_locked).length,
  );

  let cluesSaveQueue: Promise<void> = Promise.resolve();
  let cluesSaving = false;
  let pendingClues: Clues | null = null;

  // A reload must start from the saved clues, but a server event after that must not replace text that is being typed. The player id is the marker that this screen now owns the draft.
  $effect(() => {
    if (localPlayer === null || localPlayer.id === initializedPlayerId) {
      return;
    }
    initializedPlayerId = localPlayer.id;
    draftClues = cluesFromPlayer(localPlayer.clues);
  });

  // Every client that sees the finished table advances it. The action writes the same target state from every client, so two phones doing this at once cannot disagree.
  $effect(() => {
    if (room.game?.phase !== "clues" || room.players.length === 0) {
      return;
    }
    if (!room.players.every((player) => player.clues_locked)) {
      return;
    }
    void advanceToGuessWhenAllLocked();
  });

  function cluesFromPlayer(clues: Clues | null): Clues {
    return clues === null
      ? ["", "", "", ""]
      : [clues[0], clues[1], clues[2], clues[3]];
  }

  function wordsForCard(card: Card): CardWords {
    return {
      top: card[0],
      right: card[1],
      bottom: card[2],
      left: card[3],
    };
  }

  function snapshotClues(): Clues {
    return [draftClues[0], draftClues[1], draftClues[2], draftClues[3]];
  }

  function turnBoard(): void {
    boardRotation -= 90;
  }

  // Tapping a leaf turns the board the short way, so a tap on the leaf that is already closest does not spin the board most of the way around.
  function showLeaf(leafIndex: number): void {
    const targetRotation = -90 * leafIndex;
    const difference = (((targetRotation - boardRotation) % 360) + 360) % 360;
    boardRotation += difference > 180 ? difference - 360 : difference;
  }

  function handleClueInput(leafIndex: number, value: string): void {
    draftClues[leafIndex] = value;
    queueCluesSave(snapshotClues());
  }

  // Typing outruns the network. Each save sends the whole array, so saving only the newest draft once the current request returns keeps the last write equal to the latest text.
  function queueCluesSave(clues: Clues): void {
    pendingClues = clues;
    if (cluesSaving) {
      return;
    }
    cluesSaving = true;
    cluesSaveQueue = runCluesSaveQueue();
  }

  async function runCluesSaveQueue(): Promise<void> {
    try {
      while (pendingClues !== null) {
        const clues = pendingClues;
        pendingClues = null;
        await saveClues(clues);
      }
    } finally {
      cluesSaving = false;
    }
  }

  async function handleLock(): Promise<void> {
    busy = true;
    try {
      await cluesSaveQueue;
      await lockClues(snapshotClues());
    } finally {
      busy = false;
    }
  }
</script>

{#snippet clueLeaf(leafIndex: number)}
  {@const edge = LEAF_EDGES[leafIndex]}
  {@const clue = draftClues[leafIndex]}
  {#if !locked && leafIndex === currentLeaf}
    <ClueLeaf {edge} state="active" text={clue}>
      <input
        type="text"
        value={clue}
        maxlength={MAX_CLUE_LENGTH}
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        aria-label={`Clue ${leafIndex + 1}`}
        oninput={(event) =>
          handleClueInput(leafIndex, event.currentTarget.value)}
      />
    </ClueLeaf>
  {:else}
    <ClueLeaf
      {edge}
      state={clue.trim() === "" ? "empty" : "text"}
      text={clue.trim() === "" ? `Clue ${leafIndex + 1}` : clue}
      onclick={leafIndex === currentLeaf
        ? undefined
        : () => showLeaf(leafIndex)}
    />
  {/if}
{/snippet}

<PageFrame>
  <TopBar roomCode={room.game?.code ?? ""} />

  <div class="intro">
    <h1>Write your clues</h1>
    <p>Write one word that connects the two words on each side.</p>
  </div>

  <div class="board-row">
    <CloverBoard rotation={boardRotation}>
      {#snippet slots()}
        {#each answerCards as card, slotIndex (slotIndex)}
          <WordCard
            words={wordsForCard(card)}
            outerEdges={OUTER_EDGES_BY_SLOT[slotIndex]}
          />
        {/each}
      {/snippet}

      {#snippet topLeaf()}{@render clueLeaf(0)}{/snippet}
      {#snippet rightLeaf()}{@render clueLeaf(1)}{/snippet}
      {#snippet bottomLeaf()}{@render clueLeaf(2)}{/snippet}
      {#snippet leftLeaf()}{@render clueLeaf(3)}{/snippet}
    </CloverBoard>
  </div>

  <div class="turn-row">
    <Button variant="secondary" size="compact" onclick={turnBoard}>
      <svg
        aria-hidden="true"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M20 12a8 8 0 1 1-2.6-5.9"></path>
        <path d="M20 3v5h-5"></path>
      </svg>
      Turn board
    </Button>
    <div class="turn-hint">Turn the board to read and write each side.</div>
  </div>

  <div class="spacer"></div>

  <div class="players-row">
    <div class="avatars">
      {#each room.players as player, index (player.id)}
        <PlayerAvatar
          name={player.name}
          colourIndex={index}
          size={36}
          showTick={player.clues_locked}
        />
      {/each}
    </div>
    <div class="finished-count">
      {lockedCount} of {room.players.length} finished
    </div>
  </div>

  <div class="lock-action">
    {#if locked}
      <Button variant="primary" disabled>Waiting for the other players</Button>
    {:else}
      <Button
        variant="primary"
        disabled={busy || filledCount < 4}
        onclick={handleLock}
      >
        Lock my clues ({filledCount} of 4)
      </Button>
    {/if}
  </div>
</PageFrame>

<style>
  .intro {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-6);
  }

  .intro h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 30px;
    font-weight: 800;
    letter-spacing: -0.01em;
    line-height: 1.05;
  }

  .intro p {
    margin: 0;
    color: var(--colour-ink-secondary);
    font-size: 15px;
    line-height: 1.35;
  }

  .board-row {
    display: flex;
    justify-content: center;
  }

  .turn-row {
    display: flex;
    align-items: center;
    gap: var(--spacing-12);
  }

  .turn-hint {
    min-width: 0;
    color: var(--colour-ink-secondary);
    font-size: 14px;
    line-height: 1.3;
  }

  .spacer {
    flex-grow: 1;
  }

  .players-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--spacing-8) var(--spacing-12);
  }

  .avatars {
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-10);
  }

  .finished-count {
    color: var(--colour-ink-secondary);
    font-size: 13px;
    font-weight: 600;
  }

  .lock-action {
    display: grid;
  }
</style>
