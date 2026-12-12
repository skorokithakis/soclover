import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  GameRecord,
  GuessState,
  PlayerRecord,
  PlayerUpdate,
} from "./room.svelte";
import type { Guess } from "./rules";

const mocks = vi.hoisted(() => {
  class ClientResponseError extends Error {
    status: number;
    isAbort: boolean;
    response: { data: Record<string, unknown> } = { data: {} };

    constructor(status: number, message = "request failed", isAbort = false) {
      super(message);
      this.status = status;
      this.isAbort = isAbort;
    }
  }

  type UpdateHandler = (
    id: string,
    body: Record<string, unknown>,
    headers: Record<string, string>,
  ) => Promise<unknown>;

  interface Subscription {
    topic: string;
    callback: (event: unknown) => void;
    client: FakePocketBase;
  }

  const fake = {
    game: null as unknown,
    players: new Map<string, unknown>(),
    updates: [] as Array<{
      id: string;
      body: Record<string, unknown>;
      headers: Record<string, string>;
    }>,
    updateHandler: null as UpdateHandler | null,
    readHandler: null as ((id: string) => Promise<unknown>) | null,
    gameHandler: null as ((id: string) => Promise<unknown>) | null,
    createGameHandler: null as
      ((body: Record<string, unknown>) => Promise<unknown>) | null,
    lookupGameHandler: null as ((filter: string) => Promise<unknown>) | null,
    subscribeFailure: null as { topic: string; error: unknown } | null,
    onClientConnected: null as ((client: FakePocketBase) => void) | null,
    clients: [] as FakePocketBase[],
    subscriptions: [] as Subscription[],
    gameReads: 0,
    reset(): void {
      this.game = null;
      this.players = new Map();
      this.updates = [];
      this.updateHandler = null;
      this.readHandler = null;
      this.gameHandler = null;
      this.createGameHandler = null;
      this.lookupGameHandler = null;
      this.subscribeFailure = null;
      this.onClientConnected = null;
      this.clients = [];
      this.subscriptions = [];
      this.gameReads = 0;
    },
    interrupt(client: FakePocketBase): void {
      // Mirror the installed client after a dropped connection: the reconnect timer is pending and a subscribe resolves before a new connection is made.
      client.realtime.clientId = "";
      client.realtime.isConnected = false;
      client.realtime.reconnectAttempts = 1;
      client.realtime.reconnectTimer = true;
    },
    reconnect(client: FakePocketBase): void {
      // Mirror the installed client when its backoff timer finally connects.
      client.realtime.clientId = `client-${this.clients.length}`;
      client.realtime.isConnected = true;
      client.realtime.reconnectAttempts = 0;
      client.realtime.reconnectTimer = false;
    },
    async createGame(body: Record<string, unknown>): Promise<unknown> {
      if (this.createGameHandler !== null) {
        return this.createGameHandler(body);
      }
      const created = {
        id: "game00000000002",
        code: "FGHIJ",
        language: "en",
        phase: "lobby",
        current_index: 0,
        created: "2026-11-29 00:00:00.000Z",
        updated: "2026-11-29 00:00:00.000Z",
        ...body,
      };
      this.game = created;
      return created;
    },
    async lookupGame(filter: string): Promise<unknown> {
      if (this.lookupGameHandler !== null) {
        return this.lookupGameHandler(filter);
      }
      if (this.game === null) {
        throw new ClientResponseError(404);
      }
      return this.game;
    },
    async createPlayer(body: Record<string, unknown>): Promise<unknown> {
      const player = {
        id: "ccccccccccccccc",
        game: body.game,
        name: body.name,
        cards: null,
        clues: null,
        guess: null,
        clues_locked: false,
        guess_state: "",
        score: 0,
        created: "2026-11-29 00:00:00.000Z",
        updated: "2026-11-29 00:00:00.000Z",
      };
      this.players.set(player.id, player);
      return player;
    },
    async getGame(id: string): Promise<unknown> {
      this.gameReads++;
      if (this.gameHandler !== null) {
        return this.gameHandler(id);
      }
      const game = this.game as { id?: string } | null;
      if (game === null || game.id !== id) {
        throw new ClientResponseError(404);
      }
      return game;
    },
    async listPlayers(): Promise<unknown[]> {
      return [...this.players.values()];
    },
    async getPlayer(id: string): Promise<unknown> {
      if (this.readHandler !== null) {
        return this.readHandler(id);
      }
      const player = this.players.get(id);
      if (player === undefined) {
        throw new ClientResponseError(404);
      }
      return player;
    },
    async updatePlayer(
      id: string,
      body: Record<string, unknown>,
      headers: Record<string, string>,
    ): Promise<unknown> {
      this.updates.push({ id, body, headers });
      if (this.updateHandler !== null) {
        return this.updateHandler(id, body, headers);
      }
      const stored = this.players.get(id) as Record<string, unknown>;
      const next = { ...stored, ...body };
      this.players.set(id, next);
      return next;
    },
    async deletePlayer(id: string): Promise<void> {
      this.players.delete(id);
    },
  };

  class FakePocketBase {
    beforeSend: unknown;

    realtime = {
      clientId: "",
      isConnected: false,
      reconnectAttempts: 0,
      reconnectTimer: false,
      subscribe: (
        topic: string,
        callback: (event: unknown) => void,
      ): Promise<() => Promise<void>> =>
        this.subscribeRealtime(topic, callback),
      unsubscribe: async (): Promise<void> => {
        fake.subscriptions = fake.subscriptions.filter(
          (subscription) => subscription.client !== this,
        );
        if (this.realtime.clientId !== "") {
          this.realtime.clientId = "";
          this.realtime.isConnected = false;
          this.realtime.reconnectAttempts = 0;
          this.realtime.reconnectTimer = false;
        }
      },
    };

    constructor() {
      fake.clients.push(this);
    }

    // The real client keeps its reconnect backoff per client and resolves a subscribe without connecting while that backoff is pending. A fresh client starts at zero.
    async subscribeRealtime(
      topic: string,
      callback: (event: unknown) => void,
    ): Promise<() => Promise<void>> {
      const subscription: Subscription = { topic, callback, client: this };
      fake.subscriptions.push(subscription);
      if (fake.subscribeFailure?.topic === topic) {
        throw fake.subscribeFailure.error;
      }
      if (this.realtime.reconnectAttempts > 0) {
        return async () => {
          fake.subscriptions = fake.subscriptions.filter(
            (candidate) => candidate !== subscription,
          );
        };
      }
      if (topic === "PB_CONNECT") {
        this.realtime.clientId = `client-${fake.clients.length}`;
        this.realtime.isConnected = true;
        this.realtime.reconnectAttempts = 0;
        this.realtime.reconnectTimer = false;
        callback({});
        fake.onClientConnected?.(this);
      }
      return async () => {
        fake.subscriptions = fake.subscriptions.filter(
          (candidate) => candidate !== subscription,
        );
      };
    }

    filter(expression: string): string {
      return expression;
    }

    collection(name: string): unknown {
      if (name === "soclover_games") {
        return {
          getOne: (id: string) => fake.getGame(id),
          create: (body: Record<string, unknown>) => fake.createGame(body),
          getFirstListItem: (filter: string) => fake.lookupGame(filter),
          subscribe: (topic: string, callback: (event: unknown) => void) =>
            this.subscribeRealtime(topic, callback),
        };
      }
      return {
        getOne: (id: string) => fake.getPlayer(id),
        create: (body: Record<string, unknown>) => fake.createPlayer(body),
        getFullList: () => fake.listPlayers(),
        update: (
          id: string,
          body: Record<string, unknown>,
          options: { headers: Record<string, string> },
        ) => fake.updatePlayer(id, body, options.headers),
        delete: (id: string) => fake.deletePlayer(id),
        subscribe: (topic: string, callback: (event: unknown) => void) =>
          this.subscribeRealtime(topic, callback),
      };
    }
  }

  return { fake, FakePocketBase, ClientResponseError };
});

vi.mock("pocketbase", () => ({
  default: mocks.FakePocketBase,
  ClientResponseError: mocks.ClientResponseError,
}));

vi.mock("./config", () => ({ pocketBaseUrl: "http://127.0.0.1:8091" }));

const game: GameRecord = {
  id: "game00000000001",
  code: "ABCDE",
  language: "en",
  phase: "guess",
  current_index: 0,
  created: "2026-11-29 00:00:00.000Z",
  updated: "2026-11-29 00:00:00.000Z",
};

const LOCAL_PLAYER_ID = "aaaaaaaaaaaaaaa";
const OTHER_PLAYER_ID = "bbbbbbbbbbbbbbb";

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

const storedGuess = createGuess([0, 1, 2, 3], [0, 0, 0, 0, 0], [4]);

function createPlayer(id: string, name: string): PlayerRecord {
  return {
    id,
    game: game.id,
    name,
    cards: [
      ["A", "B", "C", "D"],
      ["E", "F", "G", "H"],
      ["I", "J", "K", "L"],
      ["M", "N", "O", "P"],
      ["Q", "R", "S", "T"],
    ],
    clues: ["one", "two", "three", "four"],
    guess: storedGuess,
    clues_locked: true,
    guess_state: "first",
    score: 0,
    created: "2026-11-29 00:00:00.000Z",
    updated: "2026-11-29 00:00:00.000Z",
  };
}

function deferred<Value>(): {
  promise: Promise<Value>;
  resolve: (value: Value) => void;
  reject: (error: unknown) => void;
} {
  let resolve!: (value: Value) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Value>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, resolve, reject };
}

let visibilityListener: (() => void) | null = null;

function installGlobals(): void {
  visibilityListener = null;
  const storage = new Map<string, string>([
    ["soclover.roomId", game.id],
    ["soclover.playerId", LOCAL_PLAYER_ID],
    ["soclover.name", "Alice"],
  ]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  vi.stubGlobal("document", {
    addEventListener: (event: string, listener: () => void) => {
      if (event === "visibilitychange") {
        visibilityListener = listener;
      }
    },
    visibilityState: "visible",
  });
  vi.stubGlobal("window", { location: { hash: "" } });
}

function showPage(): void {
  if (visibilityListener === null) {
    throw new Error("The room did not listen for visibility changes.");
  }
  visibilityListener();
}

function subscription(topic: string): (event: unknown) => void {
  const found = mocks.fake.subscriptions.find(
    (candidate) => candidate.topic === topic,
  );
  if (found === undefined) {
    throw new Error(`The room did not subscribe to ${topic}.`);
  }
  return found.callback;
}

function playersSubscription(): (event: unknown) => void {
  return subscription("*");
}

async function loadRoom(): Promise<typeof import("./room.svelte")> {
  vi.resetModules();
  const module = await import("./room.svelte");
  await vi.waitFor(() => expect(module.room.status).toBe("ready"));
  // The restore reports ready before its first full read finishes, and a test that starts writing while that read is on the wire would race with the record it applies. The first read takes two game lookups after the restore's own one.
  await vi.waitFor(() =>
    expect(mocks.fake.gameReads).toBeGreaterThanOrEqual(3),
  );
  return module;
}

async function makeSaveUnconfirmed(
  roomModule: typeof import("./room.svelte"),
  playerId: string,
  change: PlayerUpdate,
  expectedGuessState?: GuessState | "",
): Promise<void> {
  mocks.fake.updateHandler = () =>
    Promise.reject(new mocks.ClientResponseError(500));
  mocks.fake.readHandler = () => Promise.reject(new Error("network is down"));

  await expect(
    roomModule.updatePlayer(playerId, change, { expectedGuessState }),
  ).rejects.toThrow();
  await vi.waitFor(() =>
    expect(roomModule.room.unconfirmedPlayerIds).toContain(playerId),
  );
  mocks.fake.updateHandler = null;
  mocks.fake.readHandler = null;
}

beforeEach(() => {
  mocks.fake.reset();
  mocks.fake.game = game;
  mocks.fake.players.set(
    LOCAL_PLAYER_ID,
    createPlayer(LOCAL_PLAYER_ID, "Alice"),
  );
  mocks.fake.players.set(OTHER_PLAYER_ID, createPlayer(OTHER_PLAYER_ID, "Bob"));
  installGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("unconfirmed saves", () => {
  it("keeps a record unconfirmed when its save and the follow-up read both fail", async () => {
    const roomModule = await loadRoom();
    const previewedGuess = createGuess([1, 0, 2, 3], [0, 90, 0, 0, 0], [4]);
    await makeSaveUnconfirmed(
      roomModule,
      LOCAL_PLAYER_ID,
      { guess: previewedGuess },
      "first",
    );

    expect(roomModule.room.localPlayer?.guess).toEqual(previewedGuess);
    expect(roomModule.hasPendingPlayerWrites(LOCAL_PLAYER_ID)).toBe(true);
    expect(roomModule.hasPendingPlayerWrites()).toBe(true);
    expect(roomModule.room.hasUnconfirmedSaves).toBe(true);
    expect(roomModule.room.settledSaveCount).toBeGreaterThan(0);
  });

  it("keeps a refused check unconfirmed when the follow-up read also fails", async () => {
    const roomModule = await loadRoom();
    mocks.fake.updateHandler = () =>
      Promise.reject(new mocks.ClientResponseError(404));
    mocks.fake.readHandler = () => Promise.reject(new Error("network is down"));

    // A refused write is the prediction of the caller, so it resolves instead of rejecting and still reads the stored record. A check does not preview its result, so the record still shows the attempt that was checked.
    await expect(
      roomModule.updatePlayer(
        LOCAL_PLAYER_ID,
        { guess: storedGuess, guess_state: "done", score: 6 },
        { expectedGuessState: "first", preview: false },
      ),
    ).resolves.toBeNull();
    await vi.waitFor(() =>
      expect(roomModule.room.unconfirmedPlayerIds).toContain(LOCAL_PLAYER_ID),
    );

    expect(roomModule.room.localPlayer?.guess_state).toBe("first");
    expect(roomModule.hasPendingPlayerWrites()).toBe(true);
  });

  it("restores the stored record and play when the retry succeeds", async () => {
    const roomModule = await loadRoom();
    const previewedGuess = createGuess([1, 0, 2, 3], [0, 90, 0, 0, 0], [4]);
    await makeSaveUnconfirmed(
      roomModule,
      LOCAL_PLAYER_ID,
      { guess: previewedGuess },
      "first",
    );

    await expect(roomModule.retryUnconfirmedSaves()).resolves.toBe(true);

    expect(roomModule.room.unconfirmedPlayerIds).toEqual([]);
    expect(roomModule.hasPendingPlayerWrites()).toBe(false);
    expect(roomModule.room.localPlayer?.guess).toEqual(storedGuess);
  });

  it("reports a retry that could not read the record", async () => {
    const roomModule = await loadRoom();
    await makeSaveUnconfirmed(
      roomModule,
      LOCAL_PLAYER_ID,
      { guess: storedGuess },
      "first",
    );
    mocks.fake.readHandler = () => Promise.reject(new Error("network is down"));

    await expect(roomModule.retryUnconfirmedSaves()).resolves.toBe(false);

    expect(roomModule.room.unconfirmedPlayerIds).toContain(LOCAL_PLAYER_ID);
    expect(roomModule.hasPendingPlayerWrites()).toBe(true);
  });

  it("drops a retry whose response arrives after the session ended", async () => {
    const roomModule = await loadRoom();
    await makeSaveUnconfirmed(
      roomModule,
      LOCAL_PLAYER_ID,
      { guess: storedGuess },
      "first",
    );

    const read = deferred<unknown>();
    mocks.fake.readHandler = () => read.promise;
    const retrying = roomModule.retryUnconfirmedSaves();
    await roomModule.leaveRoom();
    read.resolve(createPlayer(LOCAL_PLAYER_ID, "Alice"));

    await retrying;

    expect(roomModule.room.game).toBeNull();
    expect(roomModule.room.players).toEqual([]);
  });

  it("applies the newest of two retries and ignores the slower, older response", async () => {
    const roomModule = await loadRoom();
    await makeSaveUnconfirmed(
      roomModule,
      LOCAL_PLAYER_ID,
      { guess: storedGuess },
      "first",
    );

    const first = deferred<unknown>();
    const second = deferred<unknown>();
    const reads = [first.promise, second.promise];
    let readCount = 0;
    mocks.fake.readHandler = () => reads[readCount++];

    const firstRetry = roomModule.retryUnconfirmedSaves();
    const secondRetry = roomModule.retryUnconfirmedSaves();

    const newer = { ...createPlayer(LOCAL_PLAYER_ID, "Alice"), score: 6 };
    const older = { ...createPlayer(LOCAL_PLAYER_ID, "Alice"), score: 1 };
    second.resolve(newer);
    await secondRetry;
    first.resolve(older);
    await firstRetry;

    expect(roomModule.room.localPlayer?.score).toBe(6);
    expect(roomModule.room.unconfirmedPlayerIds).toEqual([]);
  });

  it("settles an unconfirmed record when a reconnect reloads the room", async () => {
    const roomModule = await loadRoom();
    const previewedGuess = createGuess([1, 0, 2, 3], [0, 90, 0, 0, 0], [4]);
    await makeSaveUnconfirmed(
      roomModule,
      LOCAL_PLAYER_ID,
      { guess: previewedGuess },
      "first",
    );

    mocks.fake.readHandler = () => Promise.reject(new Error("network is down"));
    const connect = mocks.fake.subscriptions.find(
      (subscription) => subscription.topic === "PB_CONNECT",
    );
    if (connect === undefined) {
      throw new Error("The room did not subscribe to reconnects.");
    }
    connect.callback({});

    await vi.waitFor(() =>
      expect(roomModule.room.unconfirmedPlayerIds).toEqual([]),
    );
    expect(roomModule.room.localPlayer?.guess).toEqual(storedGuess);
  });

  it("keeps a record unconfirmed when the read for a missing record and the reload both fail", async () => {
    const roomModule = await loadRoom();
    mocks.fake.updateHandler = () =>
      Promise.reject(new mocks.ClientResponseError(500));
    mocks.fake.readHandler = () =>
      Promise.reject(new mocks.ClientResponseError(404));
    mocks.fake.gameHandler = () => Promise.reject(new Error("network is down"));

    await expect(
      roomModule.updatePlayer(
        LOCAL_PLAYER_ID,
        { guess: storedGuess },
        { expectedGuessState: "first" },
      ),
    ).rejects.toThrow();
    await vi.waitFor(() =>
      expect(roomModule.room.unconfirmedPlayerIds).toContain(LOCAL_PLAYER_ID),
    );
    await vi.waitFor(() =>
      expect(roomModule.room.settledSaveCount).toBeGreaterThan(0),
    );

    // The failed reload left the room unread, so the gate must still hold.
    expect(roomModule.hasPendingPlayerWrites()).toBe(true);
  });

  it("holds an unconfirmed record until the reload for a missing record finishes", async () => {
    const roomModule = await loadRoom();
    await makeSaveUnconfirmed(roomModule, OTHER_PLAYER_ID, {
      cards: null,
      clues: null,
      clues_locked: false,
      guess: null,
    });
    mocks.fake.players.delete(OTHER_PLAYER_ID);
    mocks.fake.readHandler = () =>
      Promise.reject(new mocks.ClientResponseError(404));

    const reload = deferred<unknown>();
    mocks.fake.gameHandler = () => reload.promise;
    let retried = false;
    const retrying = roomModule.retryUnconfirmedSaves().then(() => {
      retried = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(retried).toBe(false);
    expect(roomModule.hasPendingPlayerWrites()).toBe(true);

    reload.resolve(game);
    await retrying;

    expect(roomModule.room.unconfirmedPlayerIds).toEqual([]);
    expect(
      roomModule.room.players.some((player) => player.id === OTHER_PLAYER_ID),
    ).toBe(false);
  });

  it("does not let a room snapshot that started earlier clear recovery", async () => {
    const roomModule = await loadRoom();
    const snapshot = deferred<unknown>();
    const nextSnapshot = deferred<unknown>();
    let gameReads = 0;
    mocks.fake.gameHandler = () => {
      gameReads++;
      // The snapshot's two game reads share one answer. The reload's next pass waits on a read this test never finishes, so only the recovery read can settle the record.
      return gameReads <= 2 ? snapshot.promise : nextSnapshot.promise;
    };

    subscription("PB_CONNECT")({});
    await vi.waitFor(() => expect(gameReads).toBe(1));

    mocks.fake.updateHandler = () =>
      Promise.reject(new mocks.ClientResponseError(500));
    const recovery = deferred<unknown>();
    mocks.fake.readHandler = () => recovery.promise;
    const writing = roomModule.updatePlayer(
      LOCAL_PLAYER_ID,
      { guess: createGuess([1, 0, 2, 3], [0, 90, 0, 0, 0], [4]) },
      { expectedGuessState: "first" },
    );
    await expect(writing).rejects.toThrow();
    await vi.waitFor(() =>
      expect(roomModule.room.unconfirmedPlayerIds).toContain(LOCAL_PLAYER_ID),
    );

    // The older snapshot answers now. It must read again instead of applying, or it would replace the board and clear the mark before the recovery read.
    snapshot.resolve(game);
    await vi.waitFor(() => expect(gameReads).toBe(3));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(roomModule.room.unconfirmedPlayerIds).toContain(LOCAL_PLAYER_ID);

    recovery.resolve(createPlayer(LOCAL_PLAYER_ID, "Alice"));
    await vi.waitFor(() =>
      expect(roomModule.room.unconfirmedPlayerIds).toEqual([]),
    );
  });

  it("reloads the room when the unconfirmed record no longer exists", async () => {
    const roomModule = await loadRoom();
    await makeSaveUnconfirmed(roomModule, OTHER_PLAYER_ID, {
      cards: null,
      clues: null,
      clues_locked: false,
      guess: null,
    });
    mocks.fake.players.delete(OTHER_PLAYER_ID);

    await roomModule.retryUnconfirmedSaves();

    await vi.waitFor(() =>
      expect(roomModule.room.unconfirmedPlayerIds).toEqual([]),
    );
    expect(
      roomModule.room.players.some((player) => player.id === OTHER_PLAYER_ID),
    ).toBe(false);
  });

  it("forgets an unconfirmed record whose player is deleted", async () => {
    const roomModule = await loadRoom();
    await makeSaveUnconfirmed(roomModule, OTHER_PLAYER_ID, {
      cards: null,
      clues: null,
      clues_locked: false,
      guess: null,
    });

    const players = mocks.fake.subscriptions.find(
      (subscription) => subscription.topic === "*",
    );
    if (players === undefined) {
      throw new Error("The room did not subscribe to players.");
    }
    players.callback({
      action: "delete",
      record: createPlayer(OTHER_PLAYER_ID, "Bob"),
    });

    await vi.waitFor(() =>
      expect(roomModule.room.unconfirmedPlayerIds).toEqual([]),
    );
    expect(
      roomModule.room.players.some((player) => player.id === OTHER_PLAYER_ID),
    ).toBe(false);
  });

  it("blocks the record as soon as its save fails, before the read answers", async () => {
    const roomModule = await loadRoom();
    const previewedGuess = createGuess([1, 0, 2, 3], [0, 90, 0, 0, 0], [4]);
    mocks.fake.updateHandler = () =>
      Promise.reject(new mocks.ClientResponseError(500));
    const read = deferred<unknown>();
    mocks.fake.readHandler = () => read.promise;

    const writing = roomModule.updatePlayer(
      LOCAL_PLAYER_ID,
      { guess: previewedGuess },
      { expectedGuessState: "first" },
    );
    await expect(writing).rejects.toThrow();

    // The mark is in place while the read is still on the wire, not only after it fails.
    expect(roomModule.room.unconfirmedPlayerIds).toContain(LOCAL_PLAYER_ID);
    expect(roomModule.hasPendingPlayerWrites()).toBe(true);

    read.resolve(createPlayer(LOCAL_PLAYER_ID, "Alice"));
    await vi.waitFor(() =>
      expect(roomModule.room.unconfirmedPlayerIds).toEqual([]),
    );
    expect(roomModule.hasPendingPlayerWrites()).toBe(false);
    expect(roomModule.room.localPlayer?.guess).toEqual(storedGuess);
  });

  it("ignores a 404 from a read that a newer record has already overtaken", async () => {
    const roomModule = await loadRoom();
    mocks.fake.updateHandler = () =>
      Promise.reject(new mocks.ClientResponseError(500));
    const read = deferred<unknown>();
    mocks.fake.readHandler = () => read.promise;
    await expect(
      roomModule.updatePlayer(
        LOCAL_PLAYER_ID,
        { guess: storedGuess },
        { expectedGuessState: "first" },
      ),
    ).rejects.toThrow();
    await vi.waitFor(() =>
      expect(roomModule.room.unconfirmedPlayerIds).toContain(LOCAL_PLAYER_ID),
    );

    const readsBefore = mocks.fake.gameReads;
    playersSubscription()({
      action: "update",
      record: { ...createPlayer(LOCAL_PLAYER_ID, "Alice"), score: 3 },
    });
    await vi.waitFor(() =>
      expect(roomModule.room.unconfirmedPlayerIds).toEqual([]),
    );

    read.reject(new mocks.ClientResponseError(404));
    await vi.waitFor(() =>
      expect(roomModule.room.settledSaveCount).toBeGreaterThan(0),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(roomModule.room.unconfirmedPlayerIds).toEqual([]);
    expect(roomModule.room.localPlayer?.score).toBe(3);
    expect(mocks.fake.gameReads).toBe(readsBefore);
  });

  it("ignores a 404 from a read for a record that a delete has already removed", async () => {
    const roomModule = await loadRoom();
    mocks.fake.updateHandler = () =>
      Promise.reject(new mocks.ClientResponseError(500));
    const read = deferred<unknown>();
    mocks.fake.readHandler = () => read.promise;
    await expect(
      roomModule.updatePlayer(OTHER_PLAYER_ID, {
        cards: null,
        clues: null,
        clues_locked: false,
        guess: null,
      }),
    ).rejects.toThrow();
    await vi.waitFor(() =>
      expect(roomModule.room.unconfirmedPlayerIds).toContain(OTHER_PLAYER_ID),
    );

    const readsBefore = mocks.fake.gameReads;
    playersSubscription()({
      action: "delete",
      record: createPlayer(OTHER_PLAYER_ID, "Bob"),
    });
    await vi.waitFor(() =>
      expect(roomModule.room.unconfirmedPlayerIds).toEqual([]),
    );

    read.reject(new mocks.ClientResponseError(404));
    await vi.waitFor(() =>
      expect(roomModule.room.settledSaveCount).toBeGreaterThan(0),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(
      roomModule.room.players.some((player) => player.id === OTHER_PLAYER_ID),
    ).toBe(false);
    expect(mocks.fake.gameReads).toBe(readsBefore);
  });
});

describe("checks", () => {
  it("does not show a check's result before the server confirms it", async () => {
    const roomModule = await loadRoom();
    const actions = await import("./actions");
    const response = deferred<unknown>();
    mocks.fake.updateHandler = () => response.promise;

    const checking = actions.checkGuess();
    await vi.waitFor(() => expect(mocks.fake.updates).toHaveLength(1));

    expect(roomModule.room.localPlayer?.guess).toEqual(storedGuess);
    expect(roomModule.room.localPlayer?.guess_state).toBe("first");
    expect(roomModule.room.localPlayer?.score).toBe(0);

    response.resolve({
      ...createPlayer(LOCAL_PLAYER_ID, "Alice"),
      guess_state: "done",
      score: 6,
    });
    await checking;

    expect(roomModule.room.localPlayer?.guess_state).toBe("done");
    expect(roomModule.room.localPlayer?.score).toBe(6);
  });

  it("restores the stored board, attempt and score after a refused stale check", async () => {
    const roomModule = await loadRoom();
    const actions = await import("./actions");
    const secondAttempt = createGuess([0, 2, 3, 4], [0, 90, 180, 270, 0], [1]);
    mocks.fake.players.set(LOCAL_PLAYER_ID, {
      ...createPlayer(LOCAL_PLAYER_ID, "Alice"),
      guess: secondAttempt,
      guess_state: "second",
      score: 2,
    });
    mocks.fake.updateHandler = () =>
      Promise.reject(new mocks.ClientResponseError(404));

    await actions.checkGuess();

    await vi.waitFor(() =>
      expect(roomModule.room.localPlayer?.guess_state).toBe("second"),
    );
    expect(mocks.fake.updates).toHaveLength(1);
    expect(mocks.fake.updates[0].headers["X-Expected-Guess-State"]).toBe(
      "first",
    );
    expect(roomModule.room.localPlayer?.guess).toEqual(secondAttempt);
    expect(roomModule.room.localPlayer?.score).toBe(2);
    expect(roomModule.room.unconfirmedPlayerIds).toEqual([]);
  });
});

describe("player write coalescing", () => {
  it("keeps the expected attempt of a queued check when a later move joins it", async () => {
    const roomModule = await loadRoom();
    const first = deferred<unknown>();
    const second = deferred<unknown>();
    let updateCount = 0;
    mocks.fake.updateHandler = () => {
      updateCount++;
      return updateCount === 1 ? first.promise : second.promise;
    };

    const move = roomModule.updatePlayer(
      LOCAL_PLAYER_ID,
      { guess: createGuess([0, 1, 2, 3], [0, 0, 0, 0, 0], [4]) },
      { expectedGuessState: "first" },
    );
    await vi.waitFor(() => expect(mocks.fake.updates).toHaveLength(1));

    const checkedBoard = createGuess([0, 2, 3, 4], [0, 90, 180, 270, 0], [1]);
    const check = roomModule.updatePlayer(
      LOCAL_PLAYER_ID,
      { guess: checkedBoard, guess_state: "second", score: 0 },
      { expectedGuessState: "first" },
    );
    const movedBoard = createGuess([0, 2, 4, 3], [0, 90, 180, 270, 0], [1]);
    const laterMove = roomModule.updatePlayer(
      LOCAL_PLAYER_ID,
      { guess: movedBoard },
      { expectedGuessState: "second" },
    );

    first.resolve(createPlayer(LOCAL_PLAYER_ID, "Alice"));
    await vi.waitFor(() => expect(mocks.fake.updates).toHaveLength(2));

    const merged = mocks.fake.updates[1];
    expect(merged.headers["X-Expected-Guess-State"]).toBe("first");
    expect(merged.body).toEqual({
      guess: movedBoard,
      guess_state: "second",
      score: 0,
    });
    second.resolve({
      ...createPlayer(LOCAL_PLAYER_ID, "Alice"),
      guess: movedBoard,
      guess_state: "second",
    });
    await Promise.all([move, check, laterMove]);

    // The check and the move behind it went out as one save.
    expect(mocks.fake.updates).toHaveLength(2);
  });
});

describe("room connection failures", () => {
  it("reports a connection failure when the room cannot be created", async () => {
    const roomModule = await loadRoom();
    mocks.fake.createGameHandler = () =>
      Promise.reject(new mocks.ClientResponseError(0));

    await expect(roomModule.createRoom("Carol", "en")).rejects.toMatchObject({
      name: "RoomError",
      failure: "connection",
    });

    expect(roomModule.room.game).toBeNull();
    expect(roomModule.room.status).toBe("idle");
    expect(roomModule.getStoredName()).toBe("Carol");
  });

  it("reports a connection failure when joining a room fails", async () => {
    const roomModule = await loadRoom();
    mocks.fake.lookupGameHandler = () =>
      Promise.reject(new mocks.ClientResponseError(0));

    await expect(roomModule.joinRoom("ABCDE", "Carol")).rejects.toMatchObject({
      name: "RoomError",
      failure: "connection",
    });

    expect(roomModule.room.game).toBeNull();
    expect(roomModule.getStoredName()).toBe("Carol");
  });

  it("clears a new room and reports the failure when its first sync fails", async () => {
    const roomModule = await loadRoom();
    mocks.fake.subscribeFailure = {
      topic: "PB_CONNECT",
      error: new mocks.ClientResponseError(0),
    };

    await expect(roomModule.createRoom("Carol", "en")).rejects.toMatchObject({
      name: "RoomError",
      failure: "connection",
    });

    expect(roomModule.room.game).toBeNull();
    expect(roomModule.room.players).toEqual([]);
    expect(roomModule.room.playerId).toBeNull();
    expect(roomModule.room.status).toBe("idle");
    expect(roomModule.getStoredName()).toBe("Carol");
    expect(localStorage.getItem("soclover.roomId")).toBeNull();
    expect(localStorage.getItem("soclover.playerId")).toBeNull();
    expect(mocks.fake.subscriptions).toEqual([]);
  });

  it("tears down a failed subscription, keeps its error and retries cleanly", async () => {
    const roomModule = await loadRoom();
    mocks.fake.subscribeFailure = {
      topic: "*",
      error: new mocks.ClientResponseError(0),
    };

    await expect(roomModule.createRoom("Carol", "en")).rejects.toMatchObject({
      name: "RoomError",
      failure: "connection",
    });

    expect(mocks.fake.subscriptions).toEqual([]);
    expect(roomModule.room.status).toBe("idle");

    mocks.fake.subscribeFailure = null;
    await roomModule.createRoom("Carol", "en");

    expect(roomModule.room.status).toBe("ready");
    expect(mocks.fake.subscriptions).toHaveLength(3);
  });

  it("uses the awaited snapshot for the first connect and reloads on a later connect", async () => {
    const roomModule = await loadRoom();
    const readsBefore = mocks.fake.gameReads;

    await roomModule.createRoom("Carol", "en");

    expect(mocks.fake.gameReads - readsBefore).toBe(2);

    const connect = mocks.fake.subscriptions.find(
      (subscription) => subscription.topic === "PB_CONNECT",
    );
    if (connect === undefined) {
      throw new Error("The room did not subscribe to reconnects.");
    }
    connect.callback({});
    await vi.waitFor(() => expect(mocks.fake.gameReads - readsBefore).toBe(4));
  });

  it("makes the awaited snapshot read again when a reconnect arrives during its read", async () => {
    const roomModule = await loadRoom();
    const readsBefore = mocks.fake.gameReads;
    const firstRead = deferred<unknown>();
    let reads = 0;
    mocks.fake.gameHandler = () => {
      reads++;
      return reads === 1 ? firstRead.promise : Promise.resolve(mocks.fake.game);
    };

    const creating = roomModule.createRoom("Carol", "en");
    await vi.waitFor(() => expect(mocks.fake.gameReads - readsBefore).toBe(1));

    const connect = mocks.fake.subscriptions.find(
      (subscription) => subscription.topic === "PB_CONNECT",
    );
    if (connect === undefined) {
      throw new Error("The room did not subscribe to reconnects.");
    }
    connect.callback({});

    // The reconnect must invalidate the pending read, not start a second, unawaited reload.
    expect(mocks.fake.gameReads - readsBefore).toBe(1);

    firstRead.resolve(mocks.fake.game);
    await creating;

    expect(roomModule.room.status).toBe("ready");
    expect(roomModule.room.players).toHaveLength(3);
    expect(mocks.fake.gameReads - readsBefore).toBe(4);
  });

  it("invalidates the awaited snapshot when the page becomes visible during its read", async () => {
    const roomModule = await loadRoom();
    const readsBefore = mocks.fake.gameReads;
    const firstRead = deferred<unknown>();
    let reads = 0;
    mocks.fake.gameHandler = () => {
      reads++;
      return reads === 1 ? firstRead.promise : Promise.resolve(mocks.fake.game);
    };

    const creating = roomModule.createRoom("Carol", "en");
    await vi.waitFor(() => expect(mocks.fake.gameReads - readsBefore).toBe(1));

    showPage();

    // The visibility change must invalidate the pending read, not start a second, unawaited reload.
    expect(mocks.fake.gameReads - readsBefore).toBe(1);

    firstRead.resolve(mocks.fake.game);
    await creating;

    expect(roomModule.room.status).toBe("ready");
    expect(roomModule.room.players).toHaveLength(3);
    expect(mocks.fake.gameReads - readsBefore).toBe(4);

    // Once the initial sync has settled, a visible page still reloads as before.
    showPage();
    await vi.waitFor(() => expect(mocks.fake.gameReads - readsBefore).toBe(6));
  });

  it("clears the room and keeps the connection error when the initial snapshot fails", async () => {
    const roomModule = await loadRoom();
    mocks.fake.gameHandler = () =>
      Promise.reject(new mocks.ClientResponseError(0));

    await expect(roomModule.createRoom("Carol", "en")).rejects.toMatchObject({
      name: "RoomError",
      failure: "connection",
    });

    expect(roomModule.room.game).toBeNull();
    expect(roomModule.room.players).toEqual([]);
    expect(roomModule.room.playerId).toBeNull();
    expect(roomModule.room.status).toBe("idle");
    expect(mocks.fake.subscriptions).toEqual([]);
  });

  it("does not report a connection failure when the snapshot ends the session", async () => {
    const roomModule = await loadRoom();
    let reads = 0;
    mocks.fake.gameHandler = () => {
      reads++;
      return reads === 2
        ? Promise.reject(new mocks.ClientResponseError(404))
        : Promise.resolve(mocks.fake.game);
    };

    await expect(roomModule.createRoom("Carol", "en")).resolves.toBeUndefined();

    expect(roomModule.room.game).toBeNull();
    expect(roomModule.room.status).toBe("idle");
  });

  it("fails a retry explicitly while the client is in reconnect backoff", async () => {
    const roomModule = await loadRoom();
    const client = mocks.fake.clients[0];
    if (client === undefined) {
      throw new Error("The room did not create a client.");
    }
    mocks.fake.interrupt(client);

    await expect(roomModule.createRoom("Carol", "en")).rejects.toMatchObject({
      name: "RoomError",
      failure: "connection",
    });
    await expect(roomModule.createRoom("Carol", "en")).rejects.toMatchObject({
      name: "RoomError",
      failure: "connection",
    });

    expect(roomModule.room.status).toBe("idle");
    expect(roomModule.room.game).toBeNull();
    expect(mocks.fake.subscriptions).toEqual([]);
    // The SDK keeps its reconnect timer while the client is in backoff; the retry must not pretend the room is live.
    expect(client.realtime.reconnectTimer).toBe(true);

    mocks.fake.reconnect(client);
    await roomModule.createRoom("Carol", "en");

    expect(roomModule.room.status).toBe("ready");
    expect(client.realtime.isConnected).toBe(true);
  });

  it("does not show a room ready when the connection drops during activation", async () => {
    const roomModule = await loadRoom();
    mocks.fake.onClientConnected = (client) => {
      mocks.fake.onClientConnected = null;
      mocks.fake.interrupt(client);
    };

    await expect(roomModule.createRoom("Carol", "en")).rejects.toMatchObject({
      name: "RoomError",
      failure: "connection",
    });

    expect(roomModule.room.game).toBeNull();
    expect(roomModule.room.status).toBe("idle");
    expect(mocks.fake.subscriptions).toEqual([]);
  });

  it("keeps a specific join failure", async () => {
    const roomModule = await loadRoom();
    mocks.fake.lookupGameHandler = () =>
      Promise.reject(new mocks.ClientResponseError(404));

    await expect(roomModule.joinRoom("ZZZZZ", "Carol")).rejects.toMatchObject({
      name: "RoomError",
      failure: "unknown-code",
    });
  });

  it("propagates a join fault that is not a connection failure", async () => {
    const roomModule = await loadRoom();
    mocks.fake.lookupGameHandler = () =>
      Promise.reject(new mocks.ClientResponseError(500));

    await expect(roomModule.joinRoom("ABCDE", "Carol")).rejects.toMatchObject({
      status: 500,
    });
  });

  it("propagates an aborted create instead of calling it a connection failure", async () => {
    const roomModule = await loadRoom();
    mocks.fake.createGameHandler = () =>
      Promise.reject(new mocks.ClientResponseError(0, "aborted", true));

    await expect(roomModule.createRoom("Carol", "en")).rejects.toMatchObject({
      status: 0,
      isAbort: true,
    });
  });
});
