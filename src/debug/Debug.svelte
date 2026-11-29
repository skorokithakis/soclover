<script lang="ts">
  // A throwaway view for exercising the room module by hand. The production build only includes index.html, so Vite serves this file in development and leaves it out of dist.
  import {
    createRoom,
    getStoredName,
    joinRoom,
    leaveRoom,
    room,
    RoomError,
    updateGame,
    updatePlayer,
    type GamePhase,
  } from "../lib/room.svelte";
  import type { Language } from "../lib/rules";

  const phases: GamePhase[] = ["lobby", "clues", "guess", "results"];

  let name = $state(getStoredName());
  let code = $state("");
  let language = $state<Language>("en");
  let errorMessage = $state("");

  async function run(action: () => Promise<unknown>): Promise<void> {
    errorMessage = "";
    try {
      await action();
    } catch (error) {
      errorMessage =
        error instanceof RoomError
          ? `${error.failure}: ${error.message}`
          : error instanceof Error
            ? error.message
            : String(error);
    }
  }

  async function bumpScore(): Promise<void> {
    const player = room.localPlayer;
    if (player === null) {
      return;
    }
    await run(() => updatePlayer(player.id, { score: player.score + 1 }));
  }
</script>

<main>
  <h1>So Clover room debug</h1>

  <section>
    <h2>Identity</h2>
    <label>Name <input bind:value={name} /></label>
    <button onclick={() => run(() => createRoom(name, language))}>
      Create room
    </button>

    <label>Code <input bind:value={code} /></label>
    <button onclick={() => run(() => joinRoom(code, name))}>Join room</button>

    <label>
      Language
      <select bind:value={language}>
        <option value="en">en</option>
        <option value="el">el</option>
      </select>
    </label>

    <button onclick={() => run(leaveRoom)}>Leave room</button>
    <button onclick={() => run(bumpScore)}>Bump my score</button>
  </section>

  {#if errorMessage !== ""}
    <p class="error">{errorMessage}</p>
  {/if}

  <section>
    <h2>State</h2>
    <p>Status: {room.status}</p>
    <p>Game: {room.game?.id ?? "none"}</p>
    <p>Code: {room.game?.code ?? "none"}</p>
    <p>Phase: {room.game?.phase ?? "none"}</p>
    <p>Current index: {room.game?.current_index ?? "none"}</p>
    <p>Player id: {room.playerId ?? "none"}</p>
    <p>Local player: {room.localPlayer?.name ?? "none"}</p>
    <p>Host: {room.host?.name ?? "none"}</p>
    <p>Am I host: {room.isHost ? "yes" : "no"}</p>
  </section>

  <section>
    <h2>Phase controls</h2>
    {#each phases as phase}
      <button onclick={() => run(() => updateGame({ phase }))}>
        Set phase {phase}
        {#if room.game?.phase === phase}(current){/if}
      </button>
    {/each}
  </section>

  <section>
    <h2>Players ({room.players.length})</h2>
    <ol>
      {#each room.players as player (player.id)}
        <li class:local={player.id === room.playerId}>
          <strong>{player.name}</strong>
          <span>id {player.id}</span>
          <span>score {player.score}</span>
          <span>created {player.created}</span>
          {#if player.id === room.playerId}<span>(you)</span>{/if}
          {#if player.id === room.host?.id}<span>(host)</span>{/if}
        </li>
      {/each}
    </ol>
  </section>
</main>

<style>
  main {
    font-family: monospace;
    margin: 1rem;
    max-width: 60rem;
  }

  section {
    border: 1px solid #ccc;
    margin-bottom: 1rem;
    padding: 0.5rem 1rem;
  }

  label {
    display: inline-block;
    margin-right: 1rem;
  }

  button {
    margin: 0.25rem;
  }

  li span {
    margin-left: 0.75rem;
  }

  .local {
    font-weight: bold;
  }

  .error {
    background: #fdd;
    padding: 0.5rem;
  }
</style>
