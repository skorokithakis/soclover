// Game actions live here as plain functions so that screens only start an action and later tickets can reuse it. Nothing in this file touches Svelte.
import {
  hasPendingPlayerWrites,
  room,
  updateGame,
  updatePlayer,
  type PlayerRecord,
} from "./room.svelte";
import {
  applyFirstCheck,
  check,
  deal,
  placeCard,
  releaseAllHolders,
  returnCardToPool,
  scoreCheck,
  setCardHolder,
  SLOT_COUNT,
  trimClues,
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

  await updateGame({ phase: "clues" });
}

// Any player may call this, and every client writes the same absolute phase, so simultaneous presses agree instead of cancelling each other.
export async function playAgain(): Promise<void> {
  const game = room.game;
  if (game === null) {
    throw new Error("There is no room.");
  }
  await updateGame({ phase: "lobby" });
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

export async function continueWithoutPlayer(playerId: string): Promise<void> {
  const game = room.game;
  if (game === null || game.phase !== "clues") {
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

// A screen can see the finished table several times in a row while records arrive. One advance per client is enough, and it keeps the same full target state so another client's simultaneous write stays harmless.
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
    await updateGame({ phase: "guess", current_index: 0 });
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
  await updatePlayer(player.id, { guess: nextGuess });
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

  await updatePlayer(player.id, { guess: nextGuess });
}

export async function turnGuessCard(cardIndex: CardIndex): Promise<void> {
  const { player, guess } = requireActiveClover();
  if (player.guess_state === "done") {
    return;
  }

  const nextGuess = turnCard(guess, cardIndex);
  await updatePlayer(player.id, { guess: nextGuess });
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

  await updatePlayer(player.id, {
    guess: nextGuess,
    guess_state: nextState,
    score,
  });
}

// Both clients read the same current index and write the same absolute target, so a race between two presses cannot skip a clover. The check on the current clover's state also makes the second press a no-op once the first one has moved on.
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
    await updateGame({ phase: "results" });
    return;
  }
  await updateGame({ phase: "guess", current_index: nextIndex });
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

function requireLocalPlayer(): PlayerRecord {
  const player = room.localPlayer;
  if (player === null) {
    throw new Error("There is no local player.");
  }
  return player;
}
