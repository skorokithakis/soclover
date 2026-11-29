<script lang="ts">
  import PageFrame from "../components/PageFrame.svelte";
  import TopBar from "../components/TopBar.svelte";
  import type { GamePhase } from "../room.svelte";

  interface Props {
    phase: GamePhase;
    roomCode: string;
  }

  const phaseTitles: Record<GamePhase, string> = {
    lobby: "Lobby",
    clues: "Clue phase",
    guess: "Guess phase",
    results: "Results",
  };

  let { phase, roomCode }: Props = $props();
</script>

<PageFrame>
  <TopBar {roomCode} />

  <div class="intro">
    <h1>{phaseTitles[phase]}</h1>
    <p>This screen arrives in a later change.</p>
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
</style>
