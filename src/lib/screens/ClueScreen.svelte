<script lang="ts">
  import {
    advanceToGuessWhenAllLocked,
    continueWithoutPlayer,
    lockClues,
    MINIMUM_PLAYERS,
    saveClues,
  } from "../actions";
  import Button from "../components/Button.svelte";
  import CloverBoard from "../components/CloverBoard.svelte";
  import ClueLeaf from "../components/ClueLeaf.svelte";
  import ConfirmDialog from "../components/ConfirmDialog.svelte";
  import PageFrame from "../components/PageFrame.svelte";
  import PlayerAvatar from "../components/PlayerAvatar.svelte";
  import SaveRecoveryNotice from "../components/SaveRecoveryNotice.svelte";
  import TopBar from "../components/TopBar.svelte";
  import WordCard from "../components/WordCard.svelte";
  import { leafAtTop, turnBoardTowardLeaf } from "../boardRotation";
  import {
    retryUnconfirmedSaves,
    room,
    type PlayerRecord,
  } from "../room.svelte";
  import {
    countValidClues,
    isValidClue,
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
  let continuingPlayer = $state<PlayerRecord | null>(null);

  const localPlayer = $derived(room.localPlayer);
  const roundPlayers = $derived(room.roundPlayers);
  const cards = $derived(localPlayer?.cards ?? null);
  const answerCards = $derived(cards === null ? [] : cards.slice(0, 4));
  // The Turn board button turns the board clockwise to match its icon, so the button brings the leaves to the top in the order top, left, bottom, right. Each leaf saves to its own clue index, so the order of writing does not matter.
  const currentLeaf = $derived(leafAtTop(boardRotation));
  const locked = $derived(localPlayer?.clues_locked ?? false);
  // Autosave and the lock both write this player's record, so neither runs while that record is unconfirmed. The draft stays local and editable, so nothing typed is lost while a retry settles the record, and the lock sends the whole draft once it has.
  const localSaveUnconfirmed = $derived(
    localPlayer !== null && room.isPlayerUnconfirmed(localPlayer.id),
  );
  // Once the clues are locked, the leaves show what was saved: trimmed, and title-cased in a Greek room. The editable draft keeps the player's typing while unlocked so the input is never rewritten under an IME.
  const savedClues = $derived(cluesFromPlayer(localPlayer?.clues ?? null));
  const validCount = $derived(countValidClues(draftClues));
  // A clue with inner whitespace keeps its text so the player can fix it. The hint sits next to the lock button rather than in the leaf because a leaf is only 44px wide on its short side, which a second line of text would overflow; the shared hint also covers an invalid clue on a leaf that is not currently at the top.
  const hasInvalidClue = $derived(
    draftClues.some((clue) => clue.trim() !== "" && !isValidClue(clue)),
  );
  const lockedCount = $derived(
    roundPlayers.filter((player) => player.clues_locked).length,
  );
  // Mirrors the action's guard so the control only appears when the room can really afford to drop the player.
  const continueCandidates = $derived(
    roundPlayers.length - 1 >= MINIMUM_PLAYERS
      ? roundPlayers.filter(
          (player) => !player.clues_locked && player.id !== room.playerId,
        )
      : [],
  );

  // Locking, leaving the round, a drop below the minimum, or a roster record that has not been confirmed all remove the target from the candidates while the dialog may still be open.
  $effect(() => {
    const target = continuingPlayer;
    if (
      target !== null &&
      (room.hasUnconfirmedSaves ||
        !continueCandidates.some((player) => player.id === target.id))
    ) {
      continuingPlayer = null;
    }
  });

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
    // The action gives up while a save is queued or unconfirmed, and it reads that state outside the reactive graph. Reading the settle count makes this effect run again after a save settles, which is the moment the gate can open: a read that confirms a lock changes no player here, so nothing else would re-run it.
    void room.settledSaveCount;
    if (room.game?.phase !== "clues" || roundPlayers.length === 0) {
      return;
    }
    if (!roundPlayers.every((player) => player.clues_locked)) {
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
    boardRotation += 90;
  }

  // Tapping a leaf turns the board the short way, so a tap on the leaf that is already closest does not spin the board most of the way around.
  function showLeaf(leafIndex: number): void {
    boardRotation = turnBoardTowardLeaf(boardRotation, leafIndex);
  }

  function handleClueInput(leafIndex: number, value: string): void {
    draftClues[leafIndex] = value;
    // An unconfirmed record must not take another save on top of a state the server may not have. The draft keeps the typing locally, and the lock sends the whole draft once the record is settled.
    if (localSaveUnconfirmed) {
      return;
    }
    // The room module merges pending saves and writes them in order, so each keystroke can hand over the whole draft without a second queue here.
    void saveClues(snapshotClues());
  }

  async function handleLock(): Promise<void> {
    busy = true;
    try {
      await lockClues(snapshotClues());
    } finally {
      busy = false;
    }
  }

  async function handleContinue(): Promise<void> {
    const player = continuingPlayer;
    if (player === null) {
      return;
    }
    // Close first so a second tap cannot fire the action twice, and so the dialog does not wait for the network.
    continuingPlayer = null;
    // A record can turn unconfirmed between opening the dialog and confirming it, and the roster would then no longer say whether this removal is safe.
    if (room.hasUnconfirmedSaves) {
      return;
    }
    busy = true;
    try {
      await continueWithoutPlayer(player.id);
    } finally {
      busy = false;
    }
  }
</script>

{#snippet clueLeaf(leafIndex: number)}
  {@const edge = LEAF_EDGES[leafIndex]}
  {@const clue = locked ? savedClues[leafIndex] : draftClues[leafIndex]}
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
  {#snippet topBar()}
    <TopBar roomCode={room.game?.code ?? ""} />
  {/snippet}

  {#snippet lead()}
    <div class="intro">
      <h1>Write your clues</h1>
      <p>Write one word that connects the two words on each side.</p>
    </div>
  {/snippet}

  {#snippet stage()}
    <div class="board-row">
      <CloverBoard rotation={boardRotation}>
        {#snippet slots()}
          {#each answerCards as card, slotIndex (slotIndex)}
            <WordCard
              words={wordsForCard(card)}
              outerEdges={OUTER_EDGES_BY_SLOT[slotIndex]}
              shadowRotation={boardRotation}
            />
          {/each}
        {/snippet}

        {#snippet topLeaf()}{@render clueLeaf(0)}{/snippet}
        {#snippet rightLeaf()}{@render clueLeaf(1)}{/snippet}
        {#snippet bottomLeaf()}{@render clueLeaf(2)}{/snippet}
        {#snippet leftLeaf()}{@render clueLeaf(3)}{/snippet}
      </CloverBoard>
    </div>
  {/snippet}

  {#snippet rest()}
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
        {#each roundPlayers as player, index (player.id)}
          <PlayerAvatar
            name={player.name}
            colourIndex={index}
            size={36}
            showTick={player.clues_locked}
          />
        {/each}
      </div>
      <div class="finished-count">
        {lockedCount} of {roundPlayers.length} finished
      </div>
    </div>

    <!-- Any unconfirmed roster record can change whether one more removal leaves enough players, so the removals wait for a retry. -->
    {#if continueCandidates.length > 0}
      <div class="continue-actions">
        {#each continueCandidates as player (player.id)}
          <Button
            variant="quiet"
            disabled={busy || room.hasUnconfirmedSaves}
            onclick={() => (continuingPlayer = player)}
          >
            Continue without {player.name}
          </Button>
        {/each}
      </div>
    {/if}

    {#if room.hasUnconfirmedSaves}
      <SaveRecoveryNotice onretry={retryUnconfirmedSaves} />
    {/if}

    <div class="lock-action">
      {#if locked}
        <Button variant="primary" disabled>
          Waiting for the other players
        </Button>
      {:else}
        {#if hasInvalidClue}
          <p class="clue-hint">One word only</p>
        {/if}
        <Button
          variant="primary"
          disabled={busy || localSaveUnconfirmed || validCount < 4}
          onclick={handleLock}
        >
          Lock my clues ({validCount} of 4)
        </Button>
      {/if}
    </div>
  {/snippet}
</PageFrame>

{#if continuingPlayer !== null}
  <ConfirmDialog
    title={`Continue without ${continuingPlayer.name}?`}
    message="They will sit out the rest of this round."
    confirmLabel="Continue without"
    cancelLabel="Cancel"
    onconfirm={handleContinue}
    oncancel={() => (continuingPlayer = null)}
  />
{/if}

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

  .continue-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-6);
  }

  .lock-action {
    display: grid;
    gap: var(--spacing-8);
    /* The lock is the last thing on the screen, so a sticky bottom keeps it in view on a short phone without changing the reading order. The recovery notice stays in the flow above it, where scrolling can bring it clear of the pinned action. The full-bleed page colour hides the content and card shadows that scroll underneath, so no edge shows beside the bar. */
    position: sticky;
    bottom: 0;
    z-index: 10;
    margin-inline: -15px;
    padding: var(--spacing-8) 15px var(--spacing-12);
    background: var(--colour-page);
  }

  .clue-hint {
    margin: 0;
    /* The danger red is too light on the page green for 14px text, so the hint uses the ink colour and relies on its weight to stand out. */
    color: var(--colour-ink);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.3;
  }

  @media (min-width: 1000px) {
    /* The desktop column is already tall enough for the lock, and its fixed right column keeps the action in place without pinning it over the page. */
    .lock-action {
      position: static;
      margin-inline: 0;
      padding: 0;
      background: none;
    }
  }
</style>
