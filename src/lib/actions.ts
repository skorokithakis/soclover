// Game actions live here as plain functions so that screens only start an action and later tickets can reuse it. Nothing in this file touches Svelte.
import { room, updateGame, updatePlayer } from "./room.svelte";
import { deal } from "./rules";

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
