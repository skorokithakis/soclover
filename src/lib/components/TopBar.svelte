<script lang="ts">
  import { buildInviteLink } from "../inviteLink";
  import { leaveRoom, room } from "../room.svelte";
  import { transmit } from "../sound";
  import CloverMark from "./CloverMark.svelte";
  import ConfirmDialog from "./ConfirmDialog.svelte";

  interface Props {
    roomCode: string;
  }

  let { roomCode }: Props = $props();

  let copied = $state(false);
  let confirmingLeave = $state(false);
  let leaving = $state(false);
  let copiedTimer: number | undefined;

  // leaveRoom deletes the player row in the lobby and after the results, where the code lets the player join again. Mid-game it keeps the row, so the player returns under the same name instead.
  const canDeleteRecord = $derived(
    room.game?.phase === "lobby" || room.game?.phase === "results",
  );

  // The room can end while the badge still shows Copied, and the timer must not outlive the component it writes to.
  $effect(() => {
    return () => window.clearTimeout(copiedTimer);
  });

  async function copyLink(): Promise<void> {
    // Start the sound before the clipboard await. A refused clipboard permission must not silence the code, and the audio must not hold up the feedback for the copy.
    void transmit(roomCode);
    // Wait for the write, so a refused clipboard permission does not show Copied for a link that was never copied.
    await navigator.clipboard.writeText(buildInviteLink(roomCode));
    // The badge is the only feedback for a copy, so the code gives way to the word for long enough to read and no longer.
    copied = true;
    window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copied = false;
    }, 2000);
  }

  async function confirmLeave(): Promise<void> {
    // Close first so a second tap cannot start another leave, and so the dialog does not wait for the network.
    confirmingLeave = false;
    leaving = true;
    try {
      await leaveRoom();
    } finally {
      leaving = false;
    }
  }
</script>

<header class="top-bar">
  <div class="logo">
    <CloverMark size={22} colour="var(--colour-logo)" />
    So Clover
  </div>

  <div class="room-actions">
    <button
      class="room-badge"
      type="button"
      aria-label="Copy room link and play room code"
      onclick={copyLink}
    >
      Room
      <span class="room-code">{copied ? "Copied" : roomCode}</span>
    </button>

    <button
      class="leave-button"
      type="button"
      aria-label="Leave room"
      disabled={leaving}
      onclick={() => (confirmingLeave = true)}
    >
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
        <path d="M13 4H6v16h7"></path>
        <path d="M16 8l4 4-4 4"></path>
        <path d="M20 12h-8"></path>
      </svg>
    </button>
  </div>
</header>

{#if confirmingLeave}
  <ConfirmDialog
    title={canDeleteRecord ? "Leave the room?" : "Leave the game?"}
    message={canDeleteRecord
      ? "You can join again with the room code while the room is in the lobby."
      : "You stay in the player list. To come back, join with the room code and the same name."}
    confirmLabel="Leave"
    cancelLabel="Cancel"
    onconfirm={confirmLeave}
    oncancel={() => (confirmingLeave = false)}
  />
{/if}

<style>
  .top-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .logo {
    display: flex;
    align-items: center;
    gap: var(--spacing-8);
    font-family: var(--font-display);
    font-size: 19px;
    font-weight: 800;
  }

  .room-actions {
    display: flex;
    align-items: center;
    gap: var(--spacing-8);
  }

  .room-badge {
    display: flex;
    align-items: center;
    gap: var(--spacing-6);
    padding: var(--spacing-5) var(--spacing-12);
    background: var(--colour-yellow);
    color: var(--colour-ink);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-pill);
    font-family: var(--font-body);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .room-code {
    font-family: var(--font-display);
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .leave-button {
    flex: none;
    width: 32px;
    height: 32px;
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 0;
    background: var(--colour-surface);
    color: var(--colour-ink);
    border: 2px solid var(--colour-ink);
    border-radius: 50%;
    cursor: pointer;
  }

  .leave-button:disabled {
    background: var(--colour-disabled-surface);
    color: var(--colour-disabled-ink);
    border-color: var(--colour-disabled-border);
    cursor: not-allowed;
  }

  .room-badge:focus-visible,
  .leave-button:focus-visible {
    outline: 3px solid var(--colour-yellow);
    outline-offset: 2px;
  }
</style>
