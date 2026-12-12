<script lang="ts">
  import QRCode from "qrcode";
  import { MINIMUM_PLAYERS, startGame } from "../actions";
  import Button from "../components/Button.svelte";
  import ConfirmDialog from "../components/ConfirmDialog.svelte";
  import PageFrame from "../components/PageFrame.svelte";
  import PlayerAvatar from "../components/PlayerAvatar.svelte";
  import SaveRecoveryNotice from "../components/SaveRecoveryNotice.svelte";
  import TopBar from "../components/TopBar.svelte";
  import { buildInviteLink } from "../inviteLink";
  import { transmit } from "../sound";
  import {
    PLAYER_LIMIT,
    removePlayer,
    retryUnconfirmedSaves,
    room,
    type PlayerRecord,
  } from "../room.svelte";

  let showQrCode = $state(false);
  let qrCodeUrl = $state("");
  let busy = $state(false);
  let removingPlayer = $state<PlayerRecord | null>(null);

  const players = $derived(room.players);
  const canStart = $derived(players.length >= MINIMUM_PLAYERS);

  // A delete event can remove the chosen player while the dialog is open, and the dialog must not offer to remove a row that is already gone.
  $effect(() => {
    const target = removingPlayer;
    if (target !== null && !players.some((player) => player.id === target.id)) {
      removingPlayer = null;
    }
  });

  $effect(() => {
    const code = room.game?.code;
    if (code === undefined) {
      return;
    }

    const joinLink = buildInviteLink(code);
    void QRCode.toDataURL(joinLink, { margin: 1, width: 240 }).then((url) => {
      qrCodeUrl = url;
    });
  });

  async function handleStart(): Promise<void> {
    busy = true;
    try {
      await startGame();
    } finally {
      busy = false;
    }
  }

  function handleTransmit(): void {
    const code = room.game?.code;
    if (code === undefined) {
      return;
    }
    void transmit(code);
  }

  async function handleRemove(): Promise<void> {
    const player = removingPlayer;
    if (player === null) {
      return;
    }
    // Close first so a second tap cannot start another delete, and so the dialog does not wait for the network.
    removingPlayer = null;
    busy = true;
    try {
      await removePlayer(player.id);
    } finally {
      busy = false;
    }
  }
</script>

<PageFrame layout="fixed" gap={14}>
  {#snippet topBar()}
    <TopBar roomCode={room.game?.code ?? ""} />
  {/snippet}

  {#snippet stage()}
    <div class="code-card">
      <div class="code-label">Room code</div>
      <div class="code-value">{room.game?.code ?? ""}</div>
      <div class="code-hint">Tell this code to the other players</div>
      <Button variant="secondary" size="compact" onclick={handleTransmit}>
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
          <path d="M11 5L6 9H2v6h4l5 4V5z"></path>
          <path d="M15.5 8.5a5 5 0 0 1 0 7"></path>
          <path d="M19 5a10 10 0 0 1 0 14"></path>
        </svg>
        Transmit
      </Button>
    </div>

    <div class="full-width">
      <Button variant="secondary" onclick={() => (showQrCode = !showQrCode)}>
        {showQrCode ? "Hide QR code" : "Show QR code"}
      </Button>
    </div>

    {#if showQrCode}
      <div class="qr-card">
        {#if qrCodeUrl !== ""}
          <img
            class="qr-image"
            src={qrCodeUrl}
            alt={`QR code to join room ${room.game?.code ?? ""}`}
            width="240"
            height="240"
          />
        {/if}
        <div class="qr-hint">Scan to join this room</div>
      </div>
    {/if}
  {/snippet}

  {#snippet rest()}
    <div class="players-header">
      <div class="players-label">Players</div>
      <div class="players-count">{players.length} of {PLAYER_LIMIT}</div>
    </div>

    <div class="player-list">
      {#each players as player, index (player.id)}
        <div class="player">
          <PlayerAvatar name={player.name} colourIndex={index} size={34} />
          <div class="player-name">{player.name}</div>

          {#if player.id === room.host?.id}
            <span class="tag host">Host</span>
          {/if}
          {#if player.id === room.playerId}
            <span class="tag you">You</span>
          {/if}
          {#if player.id !== room.playerId}
            <Button
              variant="quiet"
              disabled={busy}
              onclick={() => (removingPlayer = player)}
            >
              Remove
            </Button>
          {/if}
        </div>
      {/each}
    </div>

    <div class="spacer"></div>

    {#if room.hasUnconfirmedSaves}
      <SaveRecoveryNotice onretry={retryUnconfirmedSaves} />
    {/if}

    {#if room.isHost}
      <div class="start-game">
        <Button
          variant="primary"
          disabled={busy || !canStart || room.hasUnconfirmedSaves}
          onclick={handleStart}
        >
          Start game
        </Button>
      </div>
    {/if}
  {/snippet}
</PageFrame>

{#if removingPlayer !== null}
  <ConfirmDialog
    title={`Remove ${removingPlayer.name}?`}
    message="They will leave the room and can join again with the same name."
    confirmLabel="Remove"
    cancelLabel="Cancel"
    onconfirm={handleRemove}
    oncancel={() => (removingPlayer = null)}
  />
{/if}

<style>
  .code-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--spacing-6);
    padding: 16px;
    background: var(--colour-yellow);
    border: 2px solid var(--colour-ink);
    border-radius: 20px;
    box-shadow: 4px 4px 0 var(--colour-ink);
  }

  .code-label {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .code-value {
    margin-right: -0.1em;
    font-family: var(--font-display);
    font-size: 60px;
    font-weight: 800;
    letter-spacing: 0.1em;
    line-height: 1;
  }

  .code-hint {
    font-size: 14px;
    font-weight: 500;
  }

  .full-width {
    display: grid;
  }

  .qr-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--spacing-8);
    padding: var(--spacing-14);
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: 20px;
    box-shadow: 4px 4px 0 var(--colour-ink);
  }

  .qr-image {
    width: 100%;
    max-width: 240px;
    height: auto;
  }

  .qr-hint {
    color: var(--colour-ink-secondary);
    font-size: 14px;
    font-weight: 600;
  }

  .players-header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }

  .players-label {
    color: var(--colour-ink-secondary);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .players-count {
    color: var(--colour-ink-secondary);
    font-size: 13px;
    font-weight: 600;
  }

  .player-list {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-8);
  }

  .player {
    height: 52px;
    display: flex;
    align-items: center;
    gap: var(--spacing-12);
    padding: 0 var(--spacing-12);
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-card);
  }

  .player-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 17px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tag {
    flex: none;
    padding: 2px 10px;
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-pill);
    font-size: 12px;
    font-weight: 700;
  }

  .tag.host {
    background: var(--colour-yellow);
  }

  .spacer {
    flex-grow: 1;
  }

  .start-game {
    width: 100%;
    display: grid;
  }
</style>
