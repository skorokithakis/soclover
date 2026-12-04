<script lang="ts">
  import PageFrame from "../components/PageFrame.svelte";
  import TopBar from "../components/TopBar.svelte";
  import { room } from "../room.svelte";
</script>

<PageFrame gap={18}>
  {#snippet topBar()}
    <TopBar roomCode={room.game?.code ?? ""} />
  {/snippet}

  <div class="message">
    <h1>The game started without you</h1>
    <p>
      You play in the next game. You can watch when the team starts to guess.
    </p>
  </div>

  <div class="spacer"></div>
</PageFrame>

<style>
  .message {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-10);
    padding: var(--spacing-14);
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: 20px;
  }

  .message h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 28px;
    font-weight: 800;
    line-height: 1.05;
  }

  .message p {
    margin: 0;
    color: var(--colour-ink-secondary);
    font-size: 15px;
    line-height: 1.35;
  }

  .spacer {
    flex-grow: 1;
  }
</style>
