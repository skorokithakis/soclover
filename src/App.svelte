<script lang="ts">
  import JoinScreen from "./lib/screens/JoinScreen.svelte";
  import LoadingScreen from "./lib/screens/LoadingScreen.svelte";
  import LobbyScreen from "./lib/screens/LobbyScreen.svelte";
  import WaitingScreen from "./lib/screens/WaitingScreen.svelte";
  import ClueScreen from "./lib/screens/ClueScreen.svelte";
  import GuessScreen from "./lib/screens/GuessScreen.svelte";
  import ResultsScreen from "./lib/screens/ResultsScreen.svelte";
  import HowToPlaySheet from "./lib/components/HowToPlaySheet.svelte";
  import { howToPlay } from "./lib/howToPlay.svelte";
  import { room } from "./lib/room.svelte";
  import { cueRoomMovedOn } from "./lib/roomCue";
  import { keepScreenOn } from "./lib/wakeLock";

  // The effect re-runs on every change to the room, and keepScreenOn ignores the ones that leave the player in the same place. App never unmounts, so the lock does not need a cleanup that would release and request it again on each re-run.
  $effect(() => {
    keepScreenOn(room.game !== null);
  });

  // The effect re-runs for every game record, and cueRoomMovedOn stays silent for all but a change of phase or clover.
  $effect(() => {
    cueRoomMovedOn(room.game);
  });
</script>

{#if room.status === "restoring"}
  <LoadingScreen />
{:else if room.status === "idle" || room.game === null}
  <JoinScreen />
{:else if room.game.phase === "lobby"}
  <LobbyScreen />
{:else if room.game.phase === "results"}
  <ResultsScreen />
{:else if room.game.phase === "clues"}
  <!-- A player who joined after the deal is not in the round. The guess phase is the team playing in the open, so that player watches it, but the clues phase holds nothing for them yet. -->
  {#if room.localPlayer !== null && room.localPlayer.cards === null}
    <WaitingScreen />
  {:else}
    <ClueScreen />
  {/if}
{:else if room.game.phase === "guess"}
  <GuessScreen />
{/if}

<!-- One sheet serves every screen, so a "?" button can open it from any of them without each screen mounting its own. -->
{#if howToPlay.open}
  <HowToPlaySheet step={howToPlay.step} />
{/if}
