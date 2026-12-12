import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GameRecord, PlayerRecord } from "./room.svelte";
import type { Cards, Guess } from "./rules";

const mocks = vi.hoisted(() => ({
  room: {
    game: null as unknown,
    players: [] as unknown[],
    playerId: null as string | null,
    hasUnconfirmedSaves: false,
    get roundPlayers(): unknown[] {
      return this.players.filter(
        (player) => (player as { cards: unknown }).cards !== null,
      );
    },
    get localPlayer(): unknown {
      return (
        this.players.find(
          (player) => (player as { id: string }).id === this.playerId,
        ) ?? null
      );
    },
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
  continueWithoutPlayer,
  dropCard,
  holdCard,
  nextClover,
  startGame,
  turnGuessCard,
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

const sampleCards: Cards = [
  ["A", "B", "C", "D"],
  ["E", "F", "G", "H"],
  ["I", "J", "K", "L"],
  ["M", "N", "O", "P"],
  ["Q", "R", "S", "T"],
];

function createPlayer(id: string, dealt = false): PlayerRecord {
  return {
    id,
    game: game.id,
    name: id,
    cards: dealt ? sampleCards : null,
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
    tried: [],
    holders: [null, null, null, null, null],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.room.game = game;
  mocks.room.hasUnconfirmedSaves = false;
  mocks.room.players = [
    createPlayer("aaaaaaaaaaaaaaa"),
    createPlayer("bbbbbbbbbbbbbbb"),
    createPlayer("ccccccccccccccc"),
  ];
  mocks.room.playerId = "aaaaaaaaaaaaaaa";
});

describe("startGame", () => {
  it("deals to every player before it moves the game to the clue phase", async () => {
    await startGame();

    expect(mocks.updatePlayer).toHaveBeenCalledTimes(3);
    expect(mocks.updateGame).toHaveBeenCalledWith({ phase: "clues" }, game);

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

  it("sends the phase and index it saw at the start when the room moves on during the deals", async () => {
    let resolveDeal!: () => void;
    mocks.updatePlayer.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveDeal = resolve;
        }),
    );

    const started = startGame();
    // Another client moves the room on while the first deal write is still on the wire.
    mocks.room.game = { ...game, phase: "guess", current_index: 3 };
    resolveDeal();
    await started;

    expect(mocks.updateGame).toHaveBeenCalledWith({ phase: "clues" }, game);
  });

  it("does nothing when the game has already left the lobby", async () => {
    mocks.room.game = { ...game, phase: "clues" };

    await startGame();

    expect(mocks.updatePlayer).not.toHaveBeenCalled();
    expect(mocks.updateGame).not.toHaveBeenCalled();
  });
});

describe("advanceToGuessWhenAllLocked", () => {
  it("waits for the queued clue writes before it moves the phase", async () => {
    const locked = createPlayer("aaaaaaaaaaaaaaa", true);
    locked.clues_locked = true;
    mocks.room.game = { ...game, phase: "clues" };
    mocks.room.players = [locked];
    mocks.hasPendingPlayerWrites.mockReturnValueOnce(true);

    await advanceToGuessWhenAllLocked();

    expect(mocks.updateGame).not.toHaveBeenCalled();
  });

  it("moves to the guess phase once every clue is locked and no write is queued", async () => {
    const locked = createPlayer("aaaaaaaaaaaaaaa", true);
    locked.clues_locked = true;
    const cluesGame = { ...game, phase: "clues" as const };
    mocks.room.game = cluesGame;
    mocks.room.players = [locked];

    await advanceToGuessWhenAllLocked();

    expect(mocks.updateGame).toHaveBeenCalledWith(
      {
        phase: "guess",
        current_index: 0,
      },
      cluesGame,
    );
  });

  it("does not wait for a player who joined after the deal", async () => {
    const locked = createPlayer("aaaaaaaaaaaaaaa", true);
    locked.clues_locked = true;
    const late = createPlayer("zzzzzzzzzzzzzzz");
    const cluesGame = { ...game, phase: "clues" as const };
    mocks.room.game = cluesGame;
    mocks.room.players = [late, locked];

    await advanceToGuessWhenAllLocked();

    expect(mocks.updateGame).toHaveBeenCalledWith(
      {
        phase: "guess",
        current_index: 0,
      },
      cluesGame,
    );
  });
});

describe("continueWithoutPlayer", () => {
  beforeEach(() => {
    mocks.room.game = { ...game, phase: "clues" };
    mocks.room.players = [
      createPlayer("aaaaaaaaaaaaaaa", true),
      createPlayer("bbbbbbbbbbbbbbb", true),
      createPlayer("ccccccccccccccc", true),
    ];
  });

  it("clears the player's round data when enough players remain", async () => {
    await continueWithoutPlayer("bbbbbbbbbbbbbbb");

    expect(mocks.updatePlayer).toHaveBeenCalledWith("bbbbbbbbbbbbbbb", {
      cards: null,
      clues: null,
      clues_locked: false,
      guess: null,
      guess_state: "",
      score: 0,
    });
  });

  it("does nothing while a roster record is unconfirmed", async () => {
    mocks.room.hasUnconfirmedSaves = true;

    await continueWithoutPlayer("bbbbbbbbbbbbbbb");

    expect(mocks.updatePlayer).not.toHaveBeenCalled();
  });

  it("does nothing when the change would leave fewer than the minimum players", async () => {
    mocks.room.players = [
      createPlayer("aaaaaaaaaaaaaaa", true),
      createPlayer("bbbbbbbbbbbbbbb", true),
    ];

    await continueWithoutPlayer("bbbbbbbbbbbbbbb");

    expect(mocks.updatePlayer).not.toHaveBeenCalled();
  });

  it("does nothing for a player who has already locked clues", async () => {
    const locked = createPlayer("bbbbbbbbbbbbbbb", true);
    locked.clues_locked = true;
    mocks.room.players = [
      createPlayer("aaaaaaaaaaaaaaa", true),
      locked,
      createPlayer("ccccccccccccccc", true),
    ];

    await continueWithoutPlayer("bbbbbbbbbbbbbbb");

    expect(mocks.updatePlayer).not.toHaveBeenCalled();
  });

  it("does nothing for the local player", async () => {
    await continueWithoutPlayer("aaaaaaaaaaaaaaa");

    expect(mocks.updatePlayer).not.toHaveBeenCalled();
  });
});

function placeInGuessPhase(players: PlayerRecord[]): GameRecord {
  const guessGame = { ...game, phase: "guess" as const, current_index: 0 };
  mocks.room.game = guessGame;
  mocks.room.players = players;
  return guessGame;
}

describe("checkGuess", () => {
  it("scores six, ends the clover and clears every holder on a fully correct first check", async () => {
    const author = createPlayer("aaaaaaaaaaaaaaa", true);
    author.guess = createGuess([0, 1, 2, 3], [0, 0, 0, 0, 0], [4]);
    author.guess.holders = ["bbbbbbbbbbbbbbb", null, null, null, null];
    author.guess_state = "first";
    placeInGuessPhase([author, createPlayer("bbbbbbbbbbbbbbb")]);

    await checkGuess();

    expect(mocks.updatePlayer).toHaveBeenCalledWith(
      author.id,
      {
        guess: { ...author.guess, holders: [null, null, null, null, null] },
        guess_state: "done",
        score: 6,
      },
      { expectedGuessState: "first", preview: false },
    );
  });

  it("fixes the correct slots and starts a second try after a failed first check", async () => {
    const author = createPlayer("aaaaaaaaaaaaaaa", true);
    author.guess = createGuess([0, 2, 3, 4], [0, 90, 180, 270, 0], [1]);
    author.guess_state = "first";
    placeInGuessPhase([author, createPlayer("bbbbbbbbbbbbbbb")]);

    await checkGuess();

    const change = mocks.updatePlayer.mock.calls[0][1];
    expect(change.guess_state).toBe("second");
    expect(change.score).toBe(0);
    expect(change.guess.fixed).toEqual([0]);
    expect(change.guess.tried).toEqual([
      { slot: 1, card: 2, rotation: 180 },
      { slot: 2, card: 3, rotation: 270 },
      { slot: 3, card: 4, rotation: 0 },
    ]);
    expect(change.guess.slots).toEqual([0, 2, 3, 4]);
    expect(change.guess.pool).toEqual([1]);
  });

  it("scores one point per correct card on the second check", async () => {
    const author = createPlayer("aaaaaaaaaaaaaaa", true);
    author.guess = createGuess([0, 1, 3, 2], [0, 0, 0, 0, 0], [4]);
    author.guess_state = "second";
    placeInGuessPhase([author, createPlayer("bbbbbbbbbbbbbbb")]);

    await checkGuess();

    expect(mocks.updatePlayer).toHaveBeenCalledWith(
      author.id,
      {
        guess: author.guess,
        guess_state: "done",
        score: 2,
      },
      { expectedGuessState: "second", preview: false },
    );
  });
});

describe("moves", () => {
  it("sends the guess state each move was computed in", async () => {
    const author = createPlayer("aaaaaaaaaaaaaaa", true);
    author.guess = createGuess([0, 1, 2, 3], [0, 0, 0, 0, 0], [4]);
    author.guess_state = "second";
    placeInGuessPhase([author, createPlayer("bbbbbbbbbbbbbbb")]);

    await holdCard(0);
    await dropCard(0, "pool");
    await turnGuessCard(0);

    expect(mocks.updatePlayer).toHaveBeenCalledTimes(3);
    for (const call of mocks.updatePlayer.mock.calls) {
      expect(call[2]).toEqual({ expectedGuessState: "second" });
    }
  });
});

describe("nextClover", () => {
  it("does nothing while the clover is not done", async () => {
    const author = createPlayer("aaaaaaaaaaaaaaa", true);
    author.guess = createGuess([0, 1, 2, 3], [0, 0, 0, 0, 0], [4]);
    placeInGuessPhase([author]);

    await nextClover();

    expect(mocks.updateGame).not.toHaveBeenCalled();
  });

  it("moves to the next index when another clover follows", async () => {
    const first = createPlayer("aaaaaaaaaaaaaaa", true);
    first.guess_state = "done";
    const guessGame = placeInGuessPhase([
      first,
      createPlayer("bbbbbbbbbbbbbbb", true),
    ]);

    await nextClover();

    expect(mocks.updateGame).toHaveBeenCalledWith(
      {
        phase: "guess",
        current_index: 1,
      },
      guessGame,
    );
  });

  it("skips a player without cards in the guess order", async () => {
    const late = createPlayer("zzzzzzzzzzzzzzz");
    const first = createPlayer("aaaaaaaaaaaaaaa", true);
    first.guess_state = "done";
    const guessGame = placeInGuessPhase([
      late,
      first,
      createPlayer("bbbbbbbbbbbbbbb", true),
    ]);

    await nextClover();

    expect(mocks.updateGame).toHaveBeenCalledWith(
      {
        phase: "guess",
        current_index: 1,
      },
      guessGame,
    );
  });

  it("moves to the results after the last clover", async () => {
    const last = createPlayer("aaaaaaaaaaaaaaa", true);
    last.guess_state = "done";
    const lastGame = { ...game, phase: "guess" as const, current_index: 2 };
    mocks.room.game = lastGame;
    mocks.room.players = [
      createPlayer("aaaaaaaaaaaaaaa", true),
      createPlayer("bbbbbbbbbbbbbbb", true),
      last,
    ];

    await nextClover();

    expect(mocks.updateGame).toHaveBeenCalledWith(
      { phase: "results" },
      lastGame,
    );
  });
});
