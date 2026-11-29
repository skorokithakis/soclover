<script lang="ts">
  import JoinScreen from "./lib/screens/JoinScreen.svelte";
  import LoadingScreen from "./lib/screens/LoadingScreen.svelte";
  import LobbyScreen from "./lib/screens/LobbyScreen.svelte";
  import ClueScreen from "./lib/screens/ClueScreen.svelte";
  import GuessScreen from "./lib/screens/GuessScreen.svelte";
  import PhasePlaceholder from "./lib/screens/PhasePlaceholder.svelte";
  import { room } from "./lib/room.svelte";
</script>

{#if room.status === "restoring"}
  <LoadingScreen />
{:else if room.game === null}
  <JoinScreen />
{:else if room.game.phase === "lobby"}
  <LobbyScreen />
{:else if room.game.phase === "clues"}
  <ClueScreen />
{:else if room.game.phase === "guess"}
  <GuessScreen />
{:else if room.game.phase === "results"}
  <PhasePlaceholder phase="results" roomCode={room.game.code} />
{/if}
