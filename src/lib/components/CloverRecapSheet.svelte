<script lang="ts">
  import { normaliseTurn } from "../boardRotation";
  import { room, type RoundPlayer } from "../room.svelte";
  import Button from "./Button.svelte";
  import DoneCloverBoard from "./DoneCloverBoard.svelte";
  import IconButton from "./IconButton.svelte";
  import PlayerAvatar from "./PlayerAvatar.svelte";
  import WordCard, { type CardEdge, type CardWords } from "./WordCard.svelte";

  interface Props {
    player: RoundPlayer;
    /** The zero-based place of the clover in the results list, which is the order the clovers were played in. */
    cloverIndex: number;
    cloverCount: number;
    onclose: () => void;
  }

  let { player, cloverIndex, cloverCount, onclose }: Props = $props();

  // The first four cards are the answer in slot order, so the fifth card is the one that was left over.
  const DECOY_CARD_INDEX = 4;
  const ALL_EDGES: readonly CardEdge[] = ["top", "right", "bottom", "left"];

  const headingId = $props.id();
  let dialog: HTMLDialogElement;

  // Every player turns only their own copy of the board, and the answer toggle is per phone too. The sheet is created for each opening, so the next clover opens upright with the team's guess showing.
  let boardRotation = $state(0);
  let showingAnswer = $state(false);

  const isLocal = $derived(player.id === room.playerId);
  const guess = $derived(player.guess);
  const statusLine = $derived(
    `Clover ${cloverIndex + 1} of ${cloverCount}. ${player.score} ${player.score === 1 ? "point" : "points"}.`,
  );

  // A native dialog in the top layer covers the whole screen and gives the sheet the browser's Escape handling and focus return to the row that opened it, which a plain overlay would have to reproduce by hand.
  $effect(() => {
    dialog.showModal();
    return () => {
      dialog.close();
    };
  });

  // The dialog closes before the screen drops it from the page. Removing an open dialog from the document does not give the focus back to the row that opened it, while closing it first does.
  function close(): void {
    dialog.close();
    onclose();
  }

  function handleCancel(event: Event): void {
    // The results screen owns the open state, so Escape closes the sheet through the screen's callback and not through the browser's own close.
    event.preventDefault();
    close();
  }

  function wordsForCard(): CardWords {
    const card = player.cards[DECOY_CARD_INDEX];
    return { top: card[0], right: card[1], bottom: card[2], left: card[3] };
  }

  function turnBoard(): void {
    boardRotation += 90;
  }

  function toggleAnswer(): void {
    showingAnswer = !showingAnswer;
  }
</script>

<dialog
  bind:this={dialog}
  class="sheet"
  aria-labelledby={headingId}
  oncancel={handleCancel}
>
  <div class="sheet-column">
    <div class="sheet-header">
      <PlayerAvatar name={player.name} colourIndex={cloverIndex} size={44} />
      <div class="clover-heading">
        <h2 id={headingId}>
          {isLocal ? "Your clover" : `${player.name}'s clover`}
        </h2>
        <div class="clover-status">{statusLine}</div>
      </div>
      <IconButton label="Close" onclick={close}>
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M6 6l12 12"></path>
          <path d="M18 6L6 18"></path>
        </svg>
      </IconButton>
    </div>

    <DoneCloverBoard
      cards={player.cards}
      {guess}
      clues={player.clues}
      rotation={boardRotation}
      {showingAnswer}
      onturn={(degrees) => (boardRotation = degrees)}
    />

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
    </div>

    <div class="toggle-row">
      <Button variant="secondary" size="compact" onclick={toggleAnswer}>
        {showingAnswer ? "Show our guess" : "Show answer"}
      </Button>
    </div>

    <div class="extra">
      <div class="extra-label">Extra card</div>
      <!-- Like a pool card on the guess screen, the extra card turns with the board, so its words read the same way up as the cards on the board. -->
      <WordCard
        words={wordsForCard()}
        turn={normaliseTurn(
          (guess === null ? 0 : guess.rotations[DECOY_CARD_INDEX]) +
            boardRotation,
        )}
        outerEdges={ALL_EDGES}
        size={72}
      />
    </div>
  </div>
</dialog>

<style>
  /* The browser gives a dialog a margin, a maximum size smaller than the window and its own padding, none of which a full-screen sheet wants. */
  .sheet {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 0;
    border: 0;
    /* A short phone cannot show the board and the extra card together, so the sheet scrolls instead of cutting the card off. */
    overflow: auto;
    background: var(--colour-page);
    color: var(--colour-ink);
    font-family: var(--font-body);
  }

  .sheet-column {
    width: 100%;
    max-width: 390px;
    /* The page colour comes from the column, so it must fill the sheet even when the content is shorter than the screen. */
    min-height: 100%;
    margin: 0 auto;
    padding: var(--spacing-20) 15px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    /* The corners of a turning board swing past its box for a moment. In the scrolling sheet that would briefly make the sheet scrollable and flash a scroll bar, so the column clips them, as the page behind the sheet does. Nothing at rest reaches the clip, because the board sits inside the column's margins. */
    overflow: clip;
  }

  .sheet-header {
    display: flex;
    align-items: center;
    gap: var(--spacing-12);
  }

  .clover-heading {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex-grow: 1;
  }

  .clover-heading h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 26px;
    font-weight: 800;
    line-height: 1.05;
  }

  .clover-status {
    color: var(--colour-ink-secondary);
    font-size: 14px;
  }

  .turn-row,
  .toggle-row {
    display: flex;
    justify-content: center;
  }

  .extra {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: var(--spacing-14);
  }

  .extra-label {
    color: var(--colour-ink-secondary);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  @media (min-width: 1000px) {
    /* The board grows with the window on a desktop, so the column grows with it and keeps the board between its margins. */
    .sheet-column {
      max-width: calc(var(--board-size) + 30px);
    }
  }
</style>
