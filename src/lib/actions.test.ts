import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GameRecord, PlayerRecord } from "./room.svelte";

const mocks = vi.hoisted(() => ({
  room: {
    game: null as unknown,
    players: [] as unknown[],
  },
  updatePlayer: vi.fn(),
  updateGame: vi.fn(),
}));

vi.mock("./room.svelte", () => ({
  room: mocks.room,
  updatePlayer: mocks.updatePlayer,
  updateGame: mocks.updateGame,
}));

import { startGame } from "./actions";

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
