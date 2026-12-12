<script lang="ts">
  import {
    checkGuess,
    dropCard,
    holdCard,
    nextClover,
    turnGuessCard,
  } from "../actions";
  import {
    leafAtTop,
    normaliseTurn,
    turnBoardTowardLeaf,
  } from "../boardRotation";
  import Banner from "../components/Banner.svelte";
  import Button from "../components/Button.svelte";
  import CardSlot from "../components/CardSlot.svelte";
  import CloverBoard from "../components/CloverBoard.svelte";
  import ClueLeaf from "../components/ClueLeaf.svelte";
  import ConfirmDialog from "../components/ConfirmDialog.svelte";
  import DoneCloverBoard from "../components/DoneCloverBoard.svelte";
  import PageFrame from "../components/PageFrame.svelte";
  import PlayerAvatar from "../components/PlayerAvatar.svelte";
  import SaveRecoveryNotice from "../components/SaveRecoveryNotice.svelte";
  import TopBar from "../components/TopBar.svelte";
  import WordCard, {
    type CardEdge,
    type CardWords,
  } from "../components/WordCard.svelte";
  import { retryUnconfirmedSaves, room, type GuessState } from "../room.svelte";
  import {
    FIRST_CHECK_SCORE,
    SLOT_COUNT,
    triedSlots,
    type Card,
    type CardIndex,
    type Rotation,
    type SlotIndex,
  } from "../rules";

  interface DragState {
    cardIndex: CardIndex;
    pointerId: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
    fromSlot: SlotIndex | null;
    size: number;
    moved: boolean;
    authorId: string;
    attempt: GuessState | "";
  }

  type Holder =
    | { nameTag: string; holderColourIndex: number }
    | { nameTag?: undefined; holderColourIndex?: undefined };

  const SLOT_INDICES: readonly SlotIndex[] = [0, 1, 2, 3];
  const ALL_EDGES: readonly CardEdge[] = ["top", "right", "bottom", "left"];
  const DRAG_THRESHOLD = 6;
  const EMPTY_WORDS: CardWords = { top: "", right: "", bottom: "", left: "" };

  // The slot order is the reading order of the answer cards, so the indexes line up with cards 0 to 3. The two edges that face outside the clover carry the strong words on that card.
  const OUTER_EDGES_BY_SLOT: readonly CardEdge[][] = [
    ["top", "left"],
    ["top", "right"],
    ["bottom", "left"],
    ["bottom", "right"],
  ];

  let drag = $state<DragState | null>(null);
  let busy = $state(false);
  // Moving on hides this clover's board on every phone for good, and one accidental tap once did that to the whole table. The dialog is keyed to the clover it was opened for, so it closes by itself when another player moves the room on, and it does not open again when the next clover is done.
  let confirmingNextForAuthorId = $state<string | null>(null);
  // The toggle is per phone and belongs to one clover. Keeping the id it was turned on for means the next clover shows the team's guess again without an effect that could run a frame late.
  let answerForCloverId = $state<string | null>(null);
  // Every player turns only their own copy of the board, so the rotation stays local to this phone.
  // The turn belongs to one clover, like the answer toggle above. Keeping the author id with the angle makes the next clover read as upright in the same update that mounts its board, so the board never animates back from the old angle.
  let turnedBoard = $state<{ authorId: string; degrees: number } | null>(null);

  const roundPlayers = $derived(room.roundPlayers);
  const authorIndex = $derived(room.game?.current_index ?? 0);
  const author = $derived(roundPlayers[authorIndex] ?? null);
  const authorIsLocal = $derived(
    author !== null && author.id === room.playerId,
  );
  // The author has already had their turn, and a player who joined after the deal is not in the round. Both watch this clover, so every interaction asks for the right to act rather than for the author's own screen, which they both lack.
  const canAct = $derived(
    !authorIsLocal &&
      roundPlayers.some((player) => player.id === room.playerId),
  );
  const cards = $derived(author?.cards ?? null);
  const guess = $derived(author?.guess ?? null);
  const guessState = $derived(author?.guess_state ?? "first");
  const done = $derived(guessState === "done");
  const secondTry = $derived(guessState === "second");
  const fixedSlots = $derived(guess?.fixed ?? []);
  // The crosses describe the placements the first check saw, so a card moved away and back shows its cross again without any state changing.
  const markedSlots = $derived(guess === null ? [] : triedSlots(guess));
  const boardRotation = $derived(
    turnedBoard !== null && turnedBoard.authorId === author?.id
      ? turnedBoard.degrees
      : 0,
  );
  const showingAnswer = $derived(done && answerForCloverId === author?.id);
  const currentLeaf = $derived(leafAtTop(boardRotation));
  const filledCount = $derived(
    guess === null
      ? 0
      : guess.slots.filter((cardIndex) => cardIndex !== null).length,
  );
  const lastClover = $derived(authorIndex >= roundPlayers.length - 1);
  const correctCount = $derived(fixedSlots.length);
  const resultPoints = $derived(author?.score ?? 0);
  // A check or a move writes this clover's record, so while the server has not confirmed that record the board is read-only and the main button must not act on the preview.
  const saveUnconfirmed = $derived(
    author !== null && room.isPlayerUnconfirmed(author.id),
  );

  const statusLine = $derived.by(() => {
    if (author === null) {
      return "";
    }
    const clover = `Clover ${authorIndex + 1} of ${roundPlayers.length}`;
    if (done) {
      return `${clover}. Done.`;
    }
    if (secondTry) {
      return `${clover}. Second try.`;
    }
    if (authorIsLocal) {
      return `${clover}. First try.`;
    }
    return `${clover}. ${author.name} stays silent.`;
  });

  const resultMessage = $derived.by(() => {
    if (resultPoints === 0) {
      return "No cards were correct. The team scores 0 points for this clover.";
    }
    const points = `${resultPoints} ${resultPoints === 1 ? "point" : "points"}`;
    if (resultPoints === FIRST_CHECK_SCORE) {
      return `All four cards were correct on the first try. The team scores ${points} for this clover.`;
    }
    if (resultPoints === SLOT_COUNT) {
      return `All four cards were correct on the second try. The team scores ${points} for this clover.`;
    }
    const verb = resultPoints === 1 ? "was" : "were";
    return `${resultPoints} of 4 cards ${verb} correct. The team scores ${points} for this clover.`;
  });

  const secondTryMessage = $derived.by(() => {
    if (correctCount === 0) {
      return "No card is correct. Move or turn the cards, then check again. You get 1 point for each correct card.";
    }
    if (correctCount === 1) {
      return "1 card is correct and stays. Move or turn the wrong ones, then check again. You get 1 point for each correct card.";
    }
    return `${correctCount} cards are correct and stay. Move or turn the wrong ones, then check again. You get 1 point for each correct card.`;
  });

  const poolHint = $derived(
    secondTry
      ? "Tap a card to turn it, or drag it to another slot."
      : "Drag a card to a slot, tap it to turn it.",
  );

  const mainLabel = $derived.by(() => {
    if (done) {
      return lastClover ? "See results" : "Next clover";
    }
    if (filledCount === SLOT_COUNT) {
      return secondTry ? "Check again" : "Check";
    }
    const remaining = SLOT_COUNT - filledCount;
    return `Put in ${remaining} more ${remaining === 1 ? "card" : "cards"}`;
  });
  // The disabled "Put in more cards" label is a status, not an action. Pinning it would cover the cards the player still has to place, so it stays in the flow until a real check or progression action replaces it.
  const pinMainAction = $derived(done || filledCount === SLOT_COUNT);

  const dragCard = $derived(
    drag === null || cards === null ? null : cards[drag.cardIndex],
  );
  const dragTurn = $derived(
    drag === null || guess === null
      ? 0
      : normaliseTurn(guess.rotations[drag.cardIndex] + boardRotation),
  );
  const dragOuterEdges = $derived.by(() => {
    if (drag === null || guess === null || drag.fromSlot === null) {
      return ALL_EDGES;
    }
    return edgesForSlot(drag.fromSlot, guess.rotations[drag.cardIndex]);
  });

  // The card turns and the board may turn too, so the strong words are the ones that end up on the two outer edges of the slot.
  function edgesForSlot(slotIndex: SlotIndex, turn: Rotation): CardEdge[] {
    const turnSteps = turn / 90;
    return OUTER_EDGES_BY_SLOT[slotIndex].map((edge) => {
      const edgeIndex = ALL_EDGES.indexOf(edge);
      return ALL_EDGES[(edgeIndex - turnSteps + 4) % 4];
    });
  }

  function wordsForCard(card: Card): CardWords {
    return { top: card[0], right: card[1], bottom: card[2], left: card[3] };
  }

  function clueFor(leafIndex: number): string {
    return author?.clues?.[leafIndex] ?? "";
  }

  function holderFor(
    cardIndex: CardIndex,
  ): { name: string; colourIndex: number } | null {
    const holderId = guess?.holders[cardIndex] ?? null;
    if (holderId === null) {
      return null;
    }
    const holderIndex = roundPlayers.findIndex(
      (player) => player.id === holderId,
    );
    if (holderIndex === -1) {
      return null;
    }
    return { name: roundPlayers[holderIndex].name, colourIndex: holderIndex };
  }

  function holderPropsFor(cardIndex: CardIndex): Holder {
    const holder = holderFor(cardIndex);
    return holder === null
      ? {}
      : { nameTag: holder.name, holderColourIndex: holder.colourIndex };
  }

  function isDragging(cardIndex: CardIndex): boolean {
    return drag !== null && drag.moved && drag.cardIndex === cardIndex;
  }

  // The gesture belongs to one clover and one attempt. A change to either makes its card index and its drop target meaningless, so the gesture ends without a write. A player who leaves the round mid-gesture, for example through a late "Continue without player", also loses the right to write. So does everyone once the board's save is unconfirmed: a drop would write the uncertain placement back as if it were the team's move. A check is settled without a preview, so the board must also stay still while one is on the wire.
  function gestureIsStale(gesture: DragState): boolean {
    return (
      !canAct ||
      busy ||
      saveUnconfirmed ||
      gesture.authorId !== (author?.id ?? "") ||
      gesture.attempt !== guessState
    );
  }

  function slotPointerHandler(
    slotIndex: SlotIndex,
    cardIndex: CardIndex | null,
  ): ((event: PointerEvent) => void) | undefined {
    if (
      cardIndex === null ||
      !canAct ||
      busy ||
      saveUnconfirmed ||
      done ||
      fixedSlots.includes(slotIndex)
    ) {
      return undefined;
    }
    return (event) => beginPress(cardIndex, slotIndex, event);
  }

  function poolPointerHandler(
    cardIndex: CardIndex,
  ): ((event: PointerEvent) => void) | undefined {
    if (!canAct || busy || saveUnconfirmed || done) {
      return undefined;
    }
    return (event) => beginPress(cardIndex, null, event);
  }

  function beginPress(
    cardIndex: CardIndex,
    fromSlot: SlotIndex | null,
    event: PointerEvent,
  ): void {
    if (drag !== null || event.button !== 0 || !event.isPrimary) {
      return;
    }
    const element = event.currentTarget;
    if (!(element instanceof HTMLElement)) {
      return;
    }

    drag = {
      cardIndex,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      fromSlot,
      // The layout width ignores the board's turn transition, so a drag that starts mid-turn does not get a preview sized to the rotated bounding box.
      size: element.offsetWidth,
      moved: false,
      authorId: author?.id ?? "",
      attempt: guessState,
    };
    event.preventDefault();
  }

  function handlePointerMove(event: PointerEvent): void {
    if (drag === null || event.pointerId !== drag.pointerId) {
      return;
    }
    if (gestureIsStale(drag)) {
      drag = null;
      return;
    }

    drag.x = event.clientX;
    drag.y = event.clientY;
    if (drag.moved) {
      return;
    }

    const distance = Math.hypot(
      event.clientX - drag.startX,
      event.clientY - drag.startY,
    );
    if (distance < DRAG_THRESHOLD) {
      return;
    }

    drag.moved = true;
    void holdCard(drag.cardIndex);
  }

  function handlePointerUp(event: PointerEvent): void {
    if (drag === null || event.pointerId !== drag.pointerId) {
      return;
    }

    const finished = drag;
    drag = null;

    if (gestureIsStale(finished)) {
      return;
    }
    if (!finished.moved) {
      void turnGuessCard(finished.cardIndex);
      return;
    }

    const element = document.elementFromPoint(event.clientX, event.clientY);
    const slotElement = element?.closest("[data-drop-slot]") ?? null;
    const slotValue = slotElement?.getAttribute("data-drop-slot") ?? null;
    if (slotValue !== null) {
      void dropCard(finished.cardIndex, Number(slotValue) as SlotIndex);
      return;
    }

    const poolElement = element?.closest("[data-drop-pool]") ?? null;
    if (poolElement !== null) {
      void dropCard(finished.cardIndex, "pool");
      return;
    }

    // A drop on anything else puts the card back where it was, and still ends the hold.
    void dropCard(finished.cardIndex, null);
  }

  function handlePointerCancel(event: PointerEvent): void {
    if (drag === null || event.pointerId !== drag.pointerId) {
      return;
    }
    const cancelled = drag;
    drag = null;
    if (cancelled.moved && !gestureIsStale(cancelled)) {
      void dropCard(cancelled.cardIndex, null);
    }
  }

  async function handleMainAction(): Promise<void> {
    if (done) {
      confirmingNextForAuthorId = author?.id ?? null;
      return;
    }
    busy = true;
    try {
      await checkGuess();
    } finally {
      busy = false;
    }
  }

  async function confirmNextClover(): Promise<void> {
    confirmingNextForAuthorId = null;
    busy = true;
    try {
      await nextClover();
    } finally {
      busy = false;
    }
  }

  function toggleAnswer(): void {
    answerForCloverId = showingAnswer ? null : (author?.id ?? null);
  }

  function setBoardRotation(degrees: number): void {
    if (author !== null) {
      turnedBoard = { authorId: author.id, degrees };
    }
  }

  function turnBoard(): void {
    setBoardRotation(boardRotation + 90);
  }

  // Tapping a leaf turns the board the short way, so the tapped clue comes to the top.
  function showLeaf(leafIndex: number): void {
    setBoardRotation(turnBoardTowardLeaf(boardRotation, leafIndex));
  }

  // A gesture can become stale without another pointer event, for example when the next clover arrives through the subscription. Clearing it here also removes the card that follows the finger.
  $effect(() => {
    if (drag !== null && gestureIsStale(drag)) {
      drag = null;
    }
  });

  $effect(() => {
    const move = (event: PointerEvent): void => handlePointerMove(event);
    const up = (event: PointerEvent): void => handlePointerUp(event);
    const cancel = (event: PointerEvent): void => handlePointerCancel(event);

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("lostpointercapture", cancel);

    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("lostpointercapture", cancel);
    };
  });
</script>

<PageFrame>
  {#snippet topBar()}
    <TopBar roomCode={room.game?.code ?? ""} />
  {/snippet}

  {#snippet lead()}
    {#if author !== null}
      <div class="clover-header">
        <PlayerAvatar name={author.name} colourIndex={authorIndex} size={44} />
        <div class="clover-heading">
          <h1>{authorIsLocal ? "Your clover" : `${author.name}'s clover`}</h1>
          <div class="clover-status">{statusLine}</div>
        </div>
      </div>
    {/if}

    {#if done}
      <Banner tone={resultPoints > 0 ? "success" : "plain"}>
        {resultMessage}
      </Banner>
    {:else if authorIsLocal}
      <Banner>Stay silent. Your team now guesses your clover.</Banner>
    {:else if secondTry}
      <Banner tone={correctCount === 0 ? "plain" : "success"}>
        {secondTryMessage}
      </Banner>
    {/if}
  {/snippet}

  {#snippet stage()}
    <!-- A new board for each clover starts upright without a transition. Resetting the angle on the same board would animate back from, say, -720deg and spin twice. The finished board is keyed as well: after a reconnect the room can jump from one finished clover to another that is already finished, and that clover must also mount upright rather than animate back from the old angle. -->
    {#key author?.id}
      {#if done}
        <DoneCloverBoard
          {cards}
          {guess}
          clues={author?.clues ?? null}
          rotation={boardRotation}
          {showingAnswer}
          onturn={setBoardRotation}
        />
      {:else}
        <div class="board-row">
          <CloverBoard rotation={boardRotation}>
            {#snippet slots()}
              {#each SLOT_INDICES as slotIndex (slotIndex)}
                {@const cardIndex = showingAnswer
                  ? slotIndex
                  : (guess?.slots[slotIndex] ?? null)}
                {@const card =
                  cards === null || cardIndex === null
                    ? null
                    : cards[cardIndex]}
                {@const turn =
                  showingAnswer || cardIndex === null || guess === null
                    ? 0
                    : guess.rotations[cardIndex]}
                <!-- The slot list is keyed by slot, so without this key a card that lands in a slot would reuse the WordCard of the card that left it, and that WordCard would animate from the old card's turn to the new card's turn. A new WordCard for each card starts at its own turn without a transition. A tap turn keeps the same card index, so it still animates. -->
                {#key cardIndex}
                  <CardSlot
                    {slotIndex}
                    words={card === null ? null : wordsForCard(card)}
                    {turn}
                    shadowRotation={boardRotation}
                    outerEdges={showingAnswer
                      ? OUTER_EDGES_BY_SLOT[slotIndex]
                      : edgesForSlot(slotIndex, turn)}
                    showTick={!showingAnswer && fixedSlots.includes(slotIndex)}
                    showCross={!showingAnswer &&
                      markedSlots.includes(slotIndex)}
                    holder={cardIndex === null
                      ? undefined
                      : (holderFor(cardIndex) ?? undefined)}
                    dragging={cardIndex !== null && isDragging(cardIndex)}
                    dropTarget={canAct &&
                      !saveUnconfirmed &&
                      !fixedSlots.includes(slotIndex)}
                    onpointerdown={slotPointerHandler(slotIndex, cardIndex)}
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
      {/if}
    {/key}
  {/snippet}

  {#snippet rest()}
    {#if room.hasUnconfirmedSaves}
      <SaveRecoveryNotice onretry={retryUnconfirmedSaves} />
    {/if}

    {#if !done && !canAct && !authorIsLocal}
      <p class="watch-hint">
        You are not in this round. You can watch, but you cannot move the cards.
      </p>
    {/if}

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

    {#if done}
      <div class="toggle-row">
        <Button variant="secondary" size="compact" onclick={toggleAnswer}>
          {showingAnswer ? "Show our guess" : "Show answer"}
        </Button>
      </div>
    {/if}

    {#if !done}
      <div class="pool-section">
        <!-- No "Cards" header: the cards are plain to see, and phone height is too short to spend a line on it. -->
        {#if canAct && !busy && !saveUnconfirmed}
          <div class="pool-hint">{poolHint}</div>
        {/if}
        <div class="pool" data-drop-pool>
          {#each guess?.pool ?? [] as cardIndex (cardIndex)}
            <WordCard
              words={cards === null
                ? EMPTY_WORDS
                : wordsForCard(cards[cardIndex])}
              turn={normaliseTurn(
                (guess?.rotations[cardIndex] ?? 0) + boardRotation,
              )}
              outerEdges={ALL_EDGES}
              size="var(--pool-card-size)"
              tilt={holderFor(cardIndex) === null ? 0 : -4}
              dragging={isDragging(cardIndex)}
              onpointerdown={poolPointerHandler(cardIndex)}
              {...holderPropsFor(cardIndex)}
            />
          {/each}
        </div>
      </div>
    {/if}

    {#if authorIsLocal && !done}
      <p class="watch-hint">
        You see each move of your team. You cannot move the cards.
      </p>
    {/if}

    {#if authorIsLocal && !done}
      <div class="author-footer">
        <div class="guesser-avatars">
          {#each roundPlayers as player, index (player.id)}
            {#if player.id !== author?.id}
              <PlayerAvatar name={player.name} colourIndex={index} size={36} />
            {/if}
          {/each}
        </div>
        <div class="guesser-count">
          {roundPlayers.length - 1}
          {roundPlayers.length - 1 === 1 ? "player guesses" : "players guess"}
        </div>
      </div>
    {/if}

    <!-- The author may move the game on once the clover is done, as before. Only players outside the round never get the button, because the actions assume a round player. -->
    {#if canAct || (authorIsLocal && done)}
      <div class="main-action" class:pinned={pinMainAction}>
        <Button
          variant="primary"
          disabled={busy ||
            saveUnconfirmed ||
            (!done && filledCount < SLOT_COUNT)}
          onclick={handleMainAction}
        >
          {mainLabel}
        </Button>
      </div>
    {/if}
  {/snippet}
</PageFrame>

{#if done && author !== null && confirmingNextForAuthorId === author.id}
  <ConfirmDialog
    title={lastClover ? "See the results?" : "Go to the next clover?"}
    message="Everyone moves on with you. You can see this clover again on the results screen."
    confirmLabel={lastClover ? "See results" : "Next clover"}
    cancelLabel="Stay"
    onconfirm={confirmNextClover}
    oncancel={() => (confirmingNextForAuthorId = null)}
  />
{/if}

{#if drag !== null && drag.moved && dragCard !== null}
  <div class="drag-layer" style:left={`${drag.x}px`} style:top={`${drag.y}px`}>
    <WordCard
      words={wordsForCard(dragCard)}
      turn={dragTurn}
      outerEdges={dragOuterEdges}
      size={drag.size}
      tilt={-4}
    />
  </div>
{/if}

<style>
  .clover-header {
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

  .clover-heading h1 {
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

  .board-row {
    display: flex;
    justify-content: center;
  }

  .turn-row {
    display: flex;
    justify-content: center;
  }

  .toggle-row {
    display: flex;
    justify-content: center;
  }

  .pool-section {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-10);
  }

  .pool-hint {
    color: var(--colour-ink-secondary);
    font-size: 14px;
    line-height: 1.35;
  }

  .pool {
    display: flex;
    flex-wrap: wrap;
    gap: var(--pool-gap);
    padding-left: 2px;
  }

  .watch-hint {
    margin: 0;
    color: var(--colour-ink-secondary);
    font-size: 15px;
    line-height: 1.35;
  }

  .author-footer {
    display: flex;
    align-items: center;
    gap: var(--spacing-10);
    margin-top: auto;
  }

  .guesser-avatars {
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-10);
  }

  .guesser-count {
    color: var(--colour-ink-secondary);
    font-size: 13px;
    font-weight: 600;
  }

  .main-action {
    display: grid;
    margin-top: auto;
  }

  /* The action is the last thing on the screen, so a sticky bottom keeps it in view on a short phone without changing the reading order. The full-bleed page colour hides the cards and their shadows that scroll underneath it, so no edge shows beside the bar. */
  .main-action.pinned {
    position: sticky;
    bottom: 0;
    z-index: 10;
    margin-inline: -15px;
    padding: var(--spacing-8) 15px var(--spacing-12);
    background: var(--colour-page);
  }

  .drag-layer {
    position: fixed;
    z-index: 50;
    pointer-events: none;
    transform: translate(-50%, -50%);
  }

  @media (min-width: 1000px) {
    /* The desktop column reads from the pool down, so the card controls follow the pool instead of sitting above it as they must on a phone. */
    .pool-section {
      order: 1;
    }

    /* A desktop column reads from its left edge, like the clue screen, so these two buttons sit under the column instead of floating in its middle. */
    .turn-row,
    .toggle-row {
      justify-content: flex-start;
    }

    .watch-hint {
      order: 2;
    }

    .turn-row {
      order: 3;
    }

    .toggle-row {
      order: 4;
    }

    .author-footer {
      order: 5;
    }

    .main-action {
      order: 6;
    }

    .main-action.pinned {
      position: static;
      margin-inline: 0;
      padding: 0;
      background: none;
    }
  }
</style>
