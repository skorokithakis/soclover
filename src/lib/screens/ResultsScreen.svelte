<script lang="ts">
  import { untrack } from "svelte";
  import { playAgain } from "../actions";
  import Button from "../components/Button.svelte";
  import CloverRecapSheet from "../components/CloverRecapSheet.svelte";
  import PageFrame from "../components/PageFrame.svelte";
  import PlayerAvatar from "../components/PlayerAvatar.svelte";
  import TopBar from "../components/TopBar.svelte";
  import { leaveRoom, room, type RoundPlayer } from "../room.svelte";
  import { FIRST_CHECK_SCORE, type Clues } from "../rules";

  let busy = $state(false);

  // A player who leaves after the results deletes their record, and every other phone would drop that row and shrink the team score. The round is over, so the screen keeps the last record of each player it has seen. The list lives here rather than in the room because App mounts this screen only for the results phase, and that unmount is what lets the next round start from the room's current players.
  let roundPlayers = $state.raw<RoundPlayer[]>(room.roundPlayers);

  $effect(() => {
    const current = room.roundPlayers;
    // Untracked so that the effect's own write does not schedule another run.
    const previous = untrack(() => roundPlayers);
    // Room order is the scoreboard order, so known players keep their place and later arrivals go to the end.
    const next = previous.map(
      (seen) => current.find((player) => player.id === seen.id) ?? seen,
    );
    for (const player of current) {
      if (!previous.some((seen) => seen.id === player.id)) {
        next.push(player);
      }
    }
    if (
      next.length !== previous.length ||
      next.some((player, index) => player !== previous[index])
    ) {
      roundPlayers = next;
    }
  });

  const teamScore = $derived(
    roundPlayers.reduce((total, player) => total + player.score, 0),
  );
  const maximumScore = $derived(roundPlayers.length * FIRST_CHECK_SCORE);

  // The sheet reads the kept list, not the room, so a player who left the room after the results can still have their clover opened.
  let openedPlayerId = $state<string | null>(null);
  const openedPlayerIndex = $derived(
    roundPlayers.findIndex((player) => player.id === openedPlayerId),
  );
  const openedPlayer = $derived(
    openedPlayerIndex === -1 ? null : roundPlayers[openedPlayerIndex],
  );

  async function handlePlayAgain(): Promise<void> {
    busy = true;
    try {
      await playAgain();
    } finally {
      busy = false;
    }
  }

  async function handleLeave(): Promise<void> {
    busy = true;
    try {
      await leaveRoom();
    } finally {
      busy = false;
    }
  }

  function cluesText(clues: Clues | null): string {
    return clues === null ? "" : clues.join(", ");
  }
</script>

<PageFrame layout="fixed" gap={14}>
  {#snippet topBar()}
    <TopBar roomCode={room.game?.code ?? ""} />
  {/snippet}

  {#snippet stage()}
    <div class="team-card">
      <div class="team-summary">
        <h1>Team score</h1>
        <div class="team-detail">
          {roundPlayers.length}
          {roundPlayers.length === 1 ? "clover" : "clovers"}, {FIRST_CHECK_SCORE}
          points each
        </div>
      </div>
      <div class="team-points">
        <span class="team-score">{teamScore}</span>
        <span class="team-maximum">of {maximumScore}</span>
      </div>
    </div>
  {/snippet}

  {#snippet rest()}
    <div class="player-list">
      {#each roundPlayers as player, index (player.id)}
        <button
          class="player"
          type="button"
          onclick={() => (openedPlayerId = player.id)}
        >
          <PlayerAvatar name={player.name} colourIndex={index} size={34} />
          <div class="player-detail">
            <div class="player-heading">
              <span class="player-name">{player.name}</span>
              {#if player.score === FIRST_CHECK_SCORE}
                <span class="first-try-tag">First try</span>
              {/if}
            </div>
            <div class="player-clues">{cluesText(player.clues)}</div>
          </div>
          <div
            class="points"
            class:perfect={player.score === FIRST_CHECK_SCORE}
          >
            {player.score}
          </div>
          <svg
            class="chevron"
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
            <path d="M9 5l7 7-7 7"></path>
          </svg>
        </button>
      {/each}
    </div>

    <div class="spacer"></div>

    <Button variant="primary" disabled={busy} onclick={handlePlayAgain}>
      Play again
    </Button>
    <!-- The top bar exit icon leaves from every screen, and the lobby lost its own Leave button for that reason. The owner kept this one on purpose: at the end of a game, play again and leave are the two real choices, so both stay large here. -->
    <Button variant="secondary" disabled={busy} onclick={handleLeave}>
      Leave room
    </Button>
  {/snippet}
</PageFrame>

{#if openedPlayer !== null}
  <CloverRecapSheet
    player={openedPlayer}
    cloverIndex={openedPlayerIndex}
    cloverCount={roundPlayers.length}
    onclose={() => (openedPlayerId = null)}
  />
{/if}

<style>
  .team-card {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--spacing-12);
    padding: 14px var(--spacing-20);
    background: var(--colour-yellow);
    border: 2px solid var(--colour-ink);
    border-radius: 20px;
    box-shadow: 4px 4px 0 var(--colour-ink);
  }

  .team-summary {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  /* The reference sizes fit 390px. A 320px phone and a two-digit team score need smaller values, so both limits scale with the viewport until they reach the reference size. */
  .team-summary h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: min(28px, 7.2vw);
    font-weight: 800;
    line-height: 1;
  }

  .team-detail {
    font-size: 14px;
    font-weight: 500;
  }

  .team-points {
    flex: none;
    display: flex;
    align-items: baseline;
    gap: var(--spacing-6);
    font-family: var(--font-display);
    font-weight: 800;
  }

  .team-score {
    font-size: min(64px, 16.4vw);
    line-height: 1;
  }

  .team-maximum {
    font-size: min(20px, 5.1vw);
    white-space: nowrap;
  }

  .player-list {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-8);
  }

  .player {
    width: 100%;
    display: flex;
    align-items: center;
    gap: var(--spacing-12);
    padding: var(--spacing-8) var(--spacing-8) var(--spacing-8)
      var(--spacing-12);
    text-align: left;
    cursor: pointer;
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-card);
  }

  .player-detail {
    flex-grow: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .player-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--spacing-8);
    font-size: 16px;
    font-weight: 700;
  }

  .player-name {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .first-try-tag {
    color: var(--colour-ink-secondary);
    font-size: 11px;
    font-weight: 700;
  }

  /* A twenty-character Greek word is wider than a 320px row's text column, and the reference shows the clues as written. */
  .player-clues {
    font-family: var(--font-hand);
    font-size: 17px;
    line-height: 1.1;
    overflow-wrap: break-word;
  }

  .points {
    flex: none;
    width: 40px;
    height: 40px;
    display: flex;
    justify-content: center;
    align-items: center;
    background: var(--colour-page);
    border: 2px solid var(--colour-ink);
    border-radius: 12px;
    font-family: var(--font-display);
    font-size: 20px;
    font-weight: 800;
  }

  .points.perfect {
    background: var(--colour-yellow);
  }

  .chevron {
    flex: none;
    /* The gap before the chevron and the row's right padding would put it further from the edge than the reference, which has it almost against the padding. */
    margin-left: -4px;
  }

  .player:focus-visible {
    outline: 3px solid var(--colour-yellow);
    outline-offset: 2px;
  }

  .spacer {
    flex-grow: 1;
  }
</style>
