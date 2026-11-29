<script lang="ts">
  import Banner from "./lib/components/Banner.svelte";
  import Button from "./lib/components/Button.svelte";
  import CloverBoard from "./lib/components/CloverBoard.svelte";
  import ClueLeaf from "./lib/components/ClueLeaf.svelte";
  import PageFrame from "./lib/components/PageFrame.svelte";
  import PlayerAvatar from "./lib/components/PlayerAvatar.svelte";
  import TopBar from "./lib/components/TopBar.svelte";
  import WordCard from "./lib/components/WordCard.svelte";

  type Rotation = 0 | 90 | 180 | 270;
  type CardTurn = 0 | 90 | 180 | 270;

  let rotation = $state<Rotation>(0);
  let cardTurn = $state<CardTurn>(0);

  function turnBoard(): void {
    rotation = ((rotation + 90) % 360) as Rotation;
  }

  function turnCard(): void {
    cardTurn = ((cardTurn + 90) % 360) as CardTurn;
  }
</script>

<PageFrame>
  <TopBar roomCode="KVRTM" />

  <div class="intro">
    <h1>Write your clues</h1>
    <p>Write one word that connects the two words on each side.</p>
  </div>

  <Banner tone="notice">Turn the board to read and write each side.</Banner>

  <div class="board-row">
    <CloverBoard {rotation}>
      {#snippet topLeaf()}
        <ClueLeaf edge="top" state="active">
          <input value="crossing" aria-label="Clue 1" autocomplete="off" />
        </ClueLeaf>
      {/snippet}

      {#snippet leftLeaf()}
        <ClueLeaf edge="left" text="γέφυρα" />
      {/snippet}

      {#snippet rightLeaf()}
        <ClueLeaf edge="right" text="zebra" />
      {/snippet}

      {#snippet bottomLeaf()}
        <ClueLeaf edge="bottom" state="empty" text="Clue 4" />
      {/snippet}

      {#snippet slots()}
        <WordCard
          words={{
            top: "RIVER",
            right: "PILOT",
            bottom: "WOOL",
            left: "CANDLE",
          }}
          outerEdges={["top", "left"]}
        />
        <WordCard
          words={{
            top: "BRIDGE",
            right: "TIGER",
            bottom: "SALT",
            left: "MIRROR",
          }}
          outerEdges={["top", "right"]}
        />
        <WordCard
          words={{ top: "ΡΟΛΟΙ", right: "ΜΕΛΙ", bottom: "ΚΥΜΑ", left: "ΦΛΟΓΑ" }}
          outerEdges={["bottom", "left"]}
        />
        <div class="empty-slot">Empty</div>
      {/snippet}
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
        stroke="var(--colour-ink)"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M20 12a8 8 0 1 1-2.6-5.9"></path>
        <path d="M20 3v5h-5"></path>
      </svg>
      Turn board
    </Button>
    <div class="turn-caption">Tap to turn the board.</div>
  </div>

  <div class="hand">
    <div class="hand-label">Cards</div>
    <div class="hand-cards">
      <WordCard
        words={{
          top: "MOON",
          right: "ROCKET",
          bottom: "SCARF",
          left: "TREASURE",
        }}
      />
      <WordCard
        tilt={-4}
        nameTag="Μαρία"
        holderColourIndex={3}
        words={{
          top: "PARROT",
          right: "FLOUR",
          bottom: "TUNNEL",
          left: "GLASS",
        }}
      />
      <WordCard
        turn={cardTurn}
        showTick
        words={{ top: "ICE", right: "SHIP", bottom: "CHAIR", left: "PIANO" }}
      />
    </div>
    <div class="turn-row">
      <Button variant="secondary" size="compact" onclick={turnCard}>
        Turn card
      </Button>
      <div class="turn-caption">Tap to turn the card.</div>
    </div>
  </div>

  <Banner tone="success">
    2 cards are correct and stay. You get 1 point for each correct card.
  </Banner>

  <div class="spacer"></div>

  <div class="players">
    <div class="avatars">
      <PlayerAvatar name="Stavros" colourIndex={0} />
      <PlayerAvatar name="Eleni" colourIndex={1} showTick />
      <PlayerAvatar name="Aris" colourIndex={2} />
      <PlayerAvatar name="Μαρία" colourIndex={3} showTick />
      <PlayerAvatar name="Nikos" colourIndex={4} />
    </div>
    <div class="progress">2 of 5 finished</div>
  </div>

  <Button variant="primary">Join room</Button>
  <Button variant="secondary">Show QR code</Button>
  <Button variant="primary" disabled>Lock my clues (3 of 4)</Button>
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

  .empty-slot {
    width: 100%;
    height: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
    padding: var(--word-card-font-size, 12px);
    background: rgba(14, 59, 39, 0.08);
    border: 2px dashed var(--colour-disabled-border);
    border-radius: calc(var(--word-card-font-size, 12px) * 14 / 12);
    color: var(--colour-ink-secondary);
    font-size: var(--word-card-font-size, 12px);
    font-weight: 600;
    text-align: center;
  }

  .turn-row {
    display: flex;
    align-items: center;
    gap: var(--spacing-12);
  }

  .turn-caption {
    flex: 1;
    min-width: 0;
    color: var(--colour-ink-secondary);
    font-size: 14px;
  }

  .hand {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-10);
  }

  .hand-label {
    color: var(--colour-ink-secondary);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .hand-cards {
    --word-card-size: min(
      108px,
      calc((100vw - 30px - var(--spacing-12) * 2 - 2px) / 3)
    );
    --word-card-font-size: min(12px, calc(var(--word-card-size) * 12 / 108));
    display: flex;
    gap: var(--spacing-12);
    padding: var(--word-card-font-size, 12px) 0 0 2px;
  }

  .spacer {
    flex-grow: 1;
  }

  .players {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--spacing-10);
  }

  .avatars {
    display: flex;
    gap: var(--spacing-10);
  }

  .progress {
    margin-left: auto;
    color: var(--colour-ink-secondary);
    font-size: 13px;
    font-weight: 600;
  }
</style>
