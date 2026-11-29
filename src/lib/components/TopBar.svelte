<script lang="ts">
  import CloverMark from "./CloverMark.svelte";

  interface Props {
    roomCode: string;
  }

  let { roomCode }: Props = $props();
</script>

<header class="top-bar">
  <div class="logo">
    <CloverMark size={22} colour="var(--colour-logo)" />
    So Clover
  </div>

  <div class="room-badge">
    Room
    <span class="room-code">{roomCode}</span>
  </div>
</header>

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

  .room-badge {
    display: flex;
    align-items: center;
    gap: var(--spacing-6);
    padding: var(--spacing-5) var(--spacing-12);
    background: var(--colour-yellow);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-pill);
    font-size: 13px;
    font-weight: 600;
  }

  .room-code {
    font-family: var(--font-display);
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
</style>
