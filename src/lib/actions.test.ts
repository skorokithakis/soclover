import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GameRecord, PlayerRecord } from "./room.svelte";
import type { Guess } from "./rules";

const mocks = vi.hoisted(() => ({
  room: {
    game: null as unknown,
    players: [] as unknown[],
  },
  updatePlayer: vi.fn(),
  updateGame: vi.fn(),
  hasPendingPlayerWrites: vi.fn(() => false),
}));

vi.mock("./room.svelte", () => ({
  room: mocks.room,
  updatePlayer: mocks.updatePlayer,
  updateGame: mocks.updateGame,
  hasPendingPlayerWrites: mocks.hasPendingPlayerWrites,
}));

import {
  advanceToGuessWhenAllLocked,
  checkGuess,
  nextClover,
  startGame,
} from "./actions";

const game: GameRecord = {
  id: "game00000000001",
  code: "ABCDE",
  language: "en",
  phase: "lobby",
  current_index: 0,
  created: "2026-11-29 00:00:00.000Z",
  updated: "2026-11-29 00:00:00.000Z",
};

function createPlayer(id: string): PlayerRecord {
  return {
    id,
    game: game.id,
    name: id,
    cards: null,
    clues: null,
    guess: null,
    clues_locked: false,
    guess_state: "",
    score: 0,
    created: "2026-11-29 00:00:00.000Z",
    updated: "2026-11-29 00:00:00.000Z",
  };
}

function createGuess(
  slots: Guess["slots"],
  rotations: Guess["rotations"],
  pool: Guess["pool"],
): Guess {
  return {
    slots,
    rotations,
    pool,
    fixed: [],
    holders: [null, null, null, null, null],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.room.game = game;
  mocks.room.players = [
    createPlayer("aaaaaaaaaaaaaaa"),
    createPlayer("bbbbbbbbbbbbbbb"),
    createPlayer("ccccccccccccccc"),
  ];
});

describe("startGame", () => {
  it("deals to every player before it moves the game to the clue phase", async () => {
    await startGame();

    expect(mocks.updatePlayer).toHaveBeenCalledTimes(3);
    expect(mocks.updateGame).toHaveBeenCalledWith({ phase: "clues" });

    const phaseCallOrder = mocks.updateGame.mock.invocationCallOrder[0];
    for (const playerCallOrder of mocks.updatePlayer.mock.invocationCallOrder) {
      expect(playerCallOrder).toBeLessThan(phaseCallOrder);
    }

    for (const [, change] of mocks.updatePlayer.mock.calls) {
      expect(change.cards).toHaveLength(5);
      expect(change.guess.slots).toEqual([null, null, null, null]);
      expect(change.clues).toBeNull();
      expect(change.clues_locked).toBe(false);
      expect(change.guess_state).toBe("first");
      expect(change.score).toBe(0);
    }
  });

  it("leaves the game in the lobby when a player write fails", async () => {
    mocks.updatePlayer.mockRejectedValueOnce(new Error("The network is down."));

    await expect(startGame()).rejects.toThrow("The network is down.");
    expect(mocks.updateGame).not.toHaveBeenCalled();
  });
});

describe("advanceToGuessWhenAllLocked", () => {
  it("waits for the queued clue writes before it moves the phase", async () => {
    const locked = createPlayer("aaaaaaaaaaaaaaa");
    locked.clues_locked = true;
    mocks.room.game = { ...game, phase: "clues" };
    mocks.room.players = [locked];
    mocks.hasPendingPlayerWrites.mockReturnValueOnce(true);

    await advanceToGuessWhenAllLocked();

    expect(mocks.updateGame).not.toHaveBeenCalled();
  });

  it("moves to the guess phase once every clue is locked and no write is queued", async () => {
    const locked = createPlayer("aaaaaaaaaaaaaaa");
    locked.clues_locked = true;
    mocks.room.game = { ...game, phase: "clues" };
    mocks.room.players = [locked];

    await advanceToGuessWhenAllLocked();

    expect(mocks.updateGame).toHaveBeenCalledWith({
      phase: "guess",
      current_index: 0,
    });
  });
});

function placeInGuessPhase(players: PlayerRecord[]): void {
  mocks.room.game = { ...game, phase: "guess", current_index: 0 };
  mocks.room.players = players;
}

describe("checkGuess", () => {
  it("scores six and ends the clover on a fully correct first check", async () => {
    const author = createPlayer("aaaaaaaaaaaaaaa");
    author.guess = createGuess([0, 1, 2, 3], [0, 0, 0, 0, 0], [4]);
    author.guess_state = "first";
    placeInGuessPhase([author, createPlayer("bbbbbbbbbbbbbbb")]);

    await checkGuess();

    expect(mocks.updatePlayer).toHaveBeenCalledWith(author.id, {
      guess: author.guess,
      guess_state: "done",
      score: 6,
    });
  });

  it("fixes the correct slots and starts a second try after a failed first check", async () => {
    const author = createPlayer("aaaaaaaaaaaaaaa");
    author.guess = createGuess([0, 2, 3, 4], [0, 90, 180, 270, 0], [1]);
    author.guess_state = "first";
    placeInGuessPhase([author, createPlayer("bbbbbbbbbbbbbbb")]);

    await checkGuess();

    const change = mocks.updatePlayer.mock.calls[0][1];
    expect(change.guess_state).toBe("second");
    expect(change.score).toBe(0);
    expect(change.guess.fixed).toEqual([0]);
    expect(change.guess.slots).toEqual([0, null, null, null]);
    expect(change.guess.pool).toEqual([1, 2, 3, 4]);
  });

  it("scores one point per correct card on the second check", async () => {
    const author = createPlayer("aaaaaaaaaaaaaaa");
    author.guess = createGuess([0, 1, 3, 2], [0, 0, 0, 0, 0], [4]);
    author.guess_state = "second";
    placeInGuessPhase([author, createPlayer("bbbbbbbbbbbbbbb")]);

    await checkGuess();

    expect(mocks.updatePlayer).toHaveBeenCalledWith(author.id, {
      guess: author.guess,
      guess_state: "done",
      score: 2,
    });
  });
});

describe("nextClover", () => {
  it("does nothing while the clover is not done", async () => {
    const author = createPlayer("aaaaaaaaaaaaaaa");
    author.guess = createGuess([0, 1, 2, 3], [0, 0, 0, 0, 0], [4]);
    placeInGuessPhase([author]);

    await nextClover();

    expect(mocks.updateGame).not.toHaveBeenCalled();
  });

  it("moves to the next index when another clover follows", async () => {
    const first = createPlayer("aaaaaaaaaaaaaaa");
    first.guess_state = "done";
    placeInGuessPhase([first, createPlayer("bbbbbbbbbbbbbbb")]);

    await nextClover();

    expect(mocks.updateGame).toHaveBeenCalledWith({
      phase: "guess",
      current_index: 1,
    });
  });

  it("moves to the results after the last clover", async () => {
    const last = createPlayer("aaaaaaaaaaaaaaa");
    last.guess_state = "done";
    mocks.room.game = { ...game, phase: "guess", current_index: 2 };
    mocks.room.players = [
      createPlayer("aaaaaaaaaaaaaaa"),
      createPlayer("bbbbbbbbbbbbbbb"),
      last,
    ];

    await nextClover();

    expect(mocks.updateGame).toHaveBeenCalledWith({ phase: "results" });
  });
});
