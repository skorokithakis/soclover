// Game actions live here as plain functions so that screens only start an action and later tickets can reuse it. Nothing in this file touches Svelte.
import {
  room,
  updateGame,
  updatePlayer,
  type PlayerRecord,
} from "./room.svelte";
import { deal, trimClues, type Clues } from "./rules";

export const MINIMUM_PLAYERS = 3;

export async function startGame(): Promise<void> {
  const game = room.game;
  if (game === null) {
    throw new Error("There is no room.");
  }

  const players = room.players;
  if (players.length < MINIMUM_PLAYERS) {
    throw new Error(
      `A game needs at least ${MINIMUM_PLAYERS} players, but the room has ${players.length}.`,
    );
  }

  const deals = deal(game.language, players.length);

  // Players first and the phase last, so that a failed write leaves the room in the lobby and the host can try again.
  for (const [index, player] of players.entries()) {
    const playerDeal = deals[index];
    await updatePlayer(player.id, {
      cards: playerDeal.cards,
      guess: playerDeal.guess,
      clues: null,
      clues_locked: false,
      guess_state: "first",
      score: 0,
    });
  }

  await updateGame({ phase: "clues" });
}

export async function saveClues(clues: Clues): Promise<void> {
  const player = requireLocalPlayer();
  await updatePlayer(player.id, { clues: trimClues(clues) });
}

export async function lockClues(clues: Clues): Promise<void> {
  const player = requireLocalPlayer();
  // One write carries both the last edits and the lock, so a reload can never see a lock with newer text missing.
  await updatePlayer(player.id, {
    clues: trimClues(clues),
    clues_locked: true,
  });
}

// A screen can see the finished table several times in a row while records arrive, and PocketBase cancels a request that repeats the previous one. One advance per client is enough, and it keeps the same full target state so another client's simultaneous write stays harmless.
let advanceRequestInFlight = false;

export async function advanceToGuessWhenAllLocked(): Promise<void> {
  const game = room.game;
  if (game === null || game.phase !== "clues") {
    return;
  }
  if (!room.players.every((player) => player.clues_locked)) {
    return;
  }
  if (advanceRequestInFlight) {
    return;
  }

  advanceRequestInFlight = true;
  try {
    await updateGame({ phase: "guess", current_index: 0 });
  } finally {
    advanceRequestInFlight = false;
  }
}

function requireLocalPlayer(): PlayerRecord {
  const player = room.localPlayer;
  if (player === null) {
    throw new Error("There is no local player.");
  }
  return player;
}
