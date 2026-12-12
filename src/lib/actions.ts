// Game actions live here as plain functions so that screens only start an action and later tickets can reuse it. Nothing in this file touches Svelte.
import {
  hasPendingPlayerWrites,
  room,
  updateGame,
  updatePlayer,
  type GameRecord,
  type PlayerRecord,
} from "./room.svelte";
import {
  applyFirstCheck,
  check,
  deal,
  normaliseClues,
  placeCard,
  releaseAllHolders,
  returnCardToPool,
  scoreCheck,
  setCardHolder,
  SLOT_COUNT,
  turnCard,
  type CardIndex,
  type Clues,
  type Guess,
  type SlotIndex,
} from "./rules";

export const MINIMUM_PLAYERS = 2;

type DropTarget = SlotIndex | "pool" | null;

export async function startGame(): Promise<void> {
  const game = room.game;
  if (game === null) {
    throw new Error("There is no room.");
  }
  // Another client may have started the game just before this press. Dealing again would replace cards that are already in play.
  if (game.phase !== "lobby") {
    return;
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

  // A player can be deleted while the deals are on the wire. Only the dealt ids count here, because Play again leaves old cards on records and room.roundPlayers would treat them as this round's players.
  const dealtPlayerIds = new Set(players.map((player) => player.id));
  const remainingPlayers = room.players.filter((player) =>
    dealtPlayerIds.has(player.id),
  );
  if (remainingPlayers.length < MINIMUM_PLAYERS) {
    return;
  }

  await updateGame({ phase: "clues" }, game);
}

// Any player may call this. When two players press at the same moment, the first write wins and the update rule turns the second into a no-op, because the room has already left the results.
export async function playAgain(): Promise<void> {
  const game = room.game;
  if (game === null) {
    throw new Error("There is no room.");
  }
  await updateGame({ phase: "lobby" }, game);
}

export async function saveClues(clues: Clues): Promise<void> {
  const player = requireLocalPlayer();
  const game = requireGame();
  await updatePlayer(player.id, {
    clues: normaliseClues(clues, game.language),
  });
}

export async function lockClues(clues: Clues): Promise<void> {
  const player = requireLocalPlayer();
  const game = requireGame();
  // One write carries both the last edits and the lock, so a reload can never see a lock with newer text missing.
  await updatePlayer(player.id, {
    clues: normaliseClues(clues, game.language),
    clues_locked: true,
  });
}

export async function continueWithoutPlayer(playerId: string): Promise<void> {
  const game = room.game;
  if (game === null || game.phase !== "clues") {
    return;
  }

  // A record that the server has not confirmed makes the roster uncertain: the preview may already count someone out whom the server still has, so a second removal could leave too few players.
  if (room.hasUnconfirmedSaves) {
    return;
  }

  const player = room.roundPlayers.find(
    (candidate) => candidate.id === playerId,
  );
  if (
    player === undefined ||
    player.clues_locked ||
    player.id === room.playerId
  ) {
    return;
  }
  // Clearing the cards takes the player out of the round, so the players left behind must still be enough to play the guess phase that follows.
  if (room.roundPlayers.length - 1 < MINIMUM_PLAYERS) {
    return;
  }

  await updatePlayer(player.id, {
    cards: null,
    clues: null,
    clues_locked: false,
    guess: null,
    guess_state: "",
    score: 0,
  });
}

// A screen can see the finished table several times in a row while records arrive. One advance per client is enough. When another client advances first, the update rule rejects this write and updateGame applies the stored game instead.
let advanceRequestInFlight = false;

export async function advanceToGuessWhenAllLocked(): Promise<void> {
  const game = room.game;
  if (game === null || game.phase !== "clues") {
    return;
  }
  if (!room.roundPlayers.every((player) => player.clues_locked)) {
    return;
  }
  if (hasPendingPlayerWrites()) {
    return;
  }
  if (advanceRequestInFlight) {
    return;
  }

  advanceRequestInFlight = true;
  try {
    await updateGame({ phase: "guess", current_index: 0 }, game);
  } finally {
    advanceRequestInFlight = false;
  }
}

export async function holdCard(cardIndex: CardIndex): Promise<void> {
  const { player, guess } = requireActiveClover();
  if (player.guess_state === "done") {
    return;
  }
  const localPlayer = requireLocalPlayer();
  const nextGuess = setCardHolder(guess, cardIndex, localPlayer.id);
  await updatePlayer(
    player.id,
    { guess: nextGuess },
    { expectedGuessState: player.guess_state },
  );
}

export async function dropCard(
  cardIndex: CardIndex,
  target: DropTarget,
): Promise<void> {
  const { player, guess } = requireActiveClover();
  if (player.guess_state === "done") {
    return;
  }

  let nextGuess: Guess;
  if (target === null) {
    nextGuess = setCardHolder(guess, cardIndex, null);
  } else if (target === "pool") {
    nextGuess = returnCardToPool(guess, cardIndex);
  } else {
    nextGuess = placeCard(guess, cardIndex, target);
  }

  await updatePlayer(
    player.id,
    { guess: nextGuess },
    { expectedGuessState: player.guess_state },
  );
}

export async function turnGuessCard(cardIndex: CardIndex): Promise<void> {
  const { player, guess } = requireActiveClover();
  if (player.guess_state === "done") {
    return;
  }

  const nextGuess = turnCard(guess, cardIndex);
  await updatePlayer(
    player.id,
    { guess: nextGuess },
    { expectedGuessState: player.guess_state },
  );
}

export async function checkGuess(): Promise<void> {
  const { player, guess } = requireActiveClover();
  if (player.guess_state === "done") {
    return;
  }
  if (guess.slots.some((cardIndex) => cardIndex === null)) {
    return;
  }

  const attempt = player.guess_state === "second" ? "second" : "first";
  const correctCount = check(guess).length;
  const failedFirstCheck = attempt === "first" && correctCount < SLOT_COUNT;
  const nextGuess = failedFirstCheck
    ? applyFirstCheck(guess)
    : releaseAllHolders(guess);
  const nextState = failedFirstCheck ? "second" : "done";
  const score = scoreCheck(guess, attempt);

  // The check names the attempt it was computed in, so the update rule rejects it once the stored record no longer shows that attempt: another check moves it on, and a deal or a removal resets it. Without it, a late first check could overwrite the stored second attempt and its score. The result is not previewed, so the marks, the score and the next-clover dialog appear only once the server accepts the check, and a refused check cannot reveal a result the room does not have.
  await updatePlayer(
    player.id,
    { guess: nextGuess, guess_state: nextState, score },
    { expectedGuessState: player.guess_state, preview: false },
  );
}

// Each press names the clover it moves on from, so two presses cannot skip a clover and a late press cannot move the room back: the update rule rejects any write whose expected phase and index the room has already left.
export async function nextClover(): Promise<void> {
  const game = room.game;
  if (game === null || game.phase !== "guess") {
    return;
  }

  const players = room.roundPlayers;
  const player = players[game.current_index];
  if (player === undefined || player.guess_state !== "done") {
    return;
  }
  if (hasPendingPlayerWrites(player.id)) {
    return;
  }

  const nextIndex = game.current_index + 1;
  if (nextIndex >= players.length) {
    await updateGame({ phase: "results" }, game);
    return;
  }
  await updateGame({ phase: "guess", current_index: nextIndex }, game);
}

function requireActiveClover(): { player: PlayerRecord; guess: Guess } {
  const game = room.game;
  if (game === null || game.phase !== "guess") {
    throw new Error("There is no clover in play.");
  }
  const player = room.roundPlayers[game.current_index];
  if (player === undefined || player.guess === null) {
    throw new Error("The clover in play has no guess.");
  }
  return { player, guess: player.guess };
}

function requireGame(): GameRecord {
  const game = room.game;
  if (game === null) {
    throw new Error("There is no room.");
  }
  return game;
}

function requireLocalPlayer(): PlayerRecord {
  const player = room.localPlayer;
  if (player === null) {
    throw new Error("There is no local player.");
  }
  return player;
}
