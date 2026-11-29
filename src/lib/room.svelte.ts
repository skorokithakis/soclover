// This module is the only place that talks to PocketBase and localStorage. Screens read the reactive room state and call the functions here instead of building requests themselves.
import PocketBase, {
  ClientResponseError,
  type RecordSubscription,
  type UnsubscribeFunc,
} from "pocketbase";
import { pocketBaseUrl } from "./config";
import type { Cards, Clues, Guess, Language } from "./rules";

export type GamePhase = "lobby" | "clues" | "guess" | "results";
export type GuessState = "first" | "second" | "done";

export interface GameRecord {
  id: string;
  code: string;
  language: Language;
  phase: GamePhase;
  current_index: number;
  created: string;
  updated: string;
}

export interface PlayerRecord {
  id: string;
  game: string;
  name: string;
  cards: Cards | null;
  clues: Clues | null;
  guess: Guess | null;
  clues_locked: boolean;
  guess_state: GuessState | "";
  score: number;
  created: string;
  updated: string;
}

// The code is deliberately missing because the server rejects a game update that submits it.
export type GameUpdate = Partial<
  Pick<GameRecord, "language" | "phase" | "current_index">
>;

// The game relation is deliberately missing because the server rejects a player update that submits it.
export type PlayerUpdate = Partial<
  Pick<
    PlayerRecord,
    | "name"
    | "cards"
    | "clues"
    | "guess"
    | "clues_locked"
    | "guess_state"
    | "score"
  >
>;

export type RoomFailure =
  "unknown-code" | "room-full" | "game-started" | "rate-limited" | "name-taken";

const FAILURE_MESSAGES: Record<RoomFailure, string> = {
  "unknown-code": "No room has that code.",
  "room-full": "This room already has six players.",
  "game-started":
    "This game has already started. Join with the name you used before.",
  "rate-limited": "Too many attempts. Wait a minute and try again.",
  "name-taken": "That name was just taken. Try again.",
};

export class RoomError extends Error {
  readonly failure: RoomFailure;

  constructor(failure: RoomFailure) {
    super(FAILURE_MESSAGES[failure]);
    this.name = "RoomError";
    this.failure = failure;
  }
}

export type RoomStatus = "idle" | "restoring" | "ready";

export const PLAYER_LIMIT = 6;
const NAME_STORAGE_KEY = "soclover.name";
const ROOM_STORAGE_KEY = "soclover.roomId";
const PLAYER_STORAGE_KEY = "soclover.playerId";

const pb = new PocketBase(pocketBaseUrl);

class RoomSession {
  // Records are replaced as a whole, so raw state avoids the cost and identity changes of a deep proxy.
  game = $state.raw<GameRecord | null>(null);
  players = $state.raw<PlayerRecord[]>([]);
  playerId = $state<string | null>(null);
  status = $state<RoomStatus>("idle");

  get localPlayer(): PlayerRecord | null {
    return (
      this.players.find((candidate) => candidate.id === this.playerId) ?? null
    );
  }

  get host(): PlayerRecord | null {
    return this.players[0] ?? null;
  }

  get isHost(): boolean {
    return this.host !== null && this.host.id === this.playerId;
  }
}

export const room = new RoomSession();

// During a join there is no room yet, so each request passes its own header. Afterwards this hook keeps the header on every request, including the update helpers that later screens call.
let activeRoomId: string | null = null;

pb.beforeSend = (url, options) => {
  if (activeRoomId !== null) {
    options.headers = { ...options.headers, "X-Room-Id": activeRoomId };
  }
  return { url, options };
};

let sessionVersion = 0;
// A reload reads a snapshot while realtime events keep arriving. This counter lets the reload notice that its snapshot is already stale and read again instead of overwriting the event.
let realtimeEventVersion = 0;
let unsubscribeConnect: UnsubscribeFunc | null = null;
let unsubscribeGame: UnsubscribeFunc | null = null;
let unsubscribePlayers: UnsubscribeFunc | null = null;

export async function createRoom(
  name: string,
  language: Language,
): Promise<void> {
  const trimmedName = name.trim();
  saveName(trimmedName);
  await resetSession();

  const game = await pb.collection<GameRecord>("soclover_games").create({
    language,
    phase: "lobby",
    current_index: 0,
  });
  const player = await createPlayerRecord(game.id, trimmedName);

  await activate(game, [player], player.id);
}

export async function joinRoom(code: string, name: string): Promise<void> {
  const trimmedName = name.trim();
  const normalizedCode = code.trim().toUpperCase();
  saveName(trimmedName);
  await resetSession();

  let game: GameRecord;
  try {
    game = await pb
      .collection<GameRecord>("soclover_games")
      .getFirstListItem(pb.filter("code = {:code}", { code: normalizedCode }), {
        headers: { "X-Room-Code": normalizedCode },
      });
  } catch (error) {
    throw translateError(error, { notFound: "unknown-code" });
  }

  const players = await listPlayers(game.id);
  let player = players.find((candidate) => candidate.name === trimmedName);

  if (player === undefined) {
    if (game.phase !== "lobby") {
      throw new RoomError("game-started");
    }
    if (players.length >= PLAYER_LIMIT) {
      throw new RoomError("room-full");
    }
    player = await createPlayerRecord(game.id, trimmedName);
    players.push(player);
    sortPlayersInPlace(players);
  }

  await activate(game, players, player.id);
}

export async function leaveRoom(): Promise<void> {
  const game = room.game;
  const player = room.localPlayer;

  // The delete rule allows a player to leave only in the lobby or after the results, so mid-game departures keep the record for the team.
  if (
    game !== null &&
    player !== null &&
    (game.phase === "lobby" || game.phase === "results")
  ) {
    await pb
      .collection<PlayerRecord>("soclover_players")
      .delete(player.id, { headers: { "X-Room-Id": game.id } });
  }

  await resetSession();
}

export async function updateGame(change: GameUpdate): Promise<GameRecord> {
  const game = requireGame();
  const updated = await pb
    .collection<GameRecord>("soclover_games")
    .update(game.id, change);
  room.game = updated;
  return updated;
}

export async function updatePlayer(
  playerId: string,
  change: PlayerUpdate,
): Promise<PlayerRecord> {
  const game = requireGame();
  const updated = await pb
    .collection<PlayerRecord>("soclover_players")
    .update(playerId, change, { headers: { "X-Room-Id": game.id } });

  const isKnownPlayer = room.players.some(
    (candidate) => candidate.id === playerId,
  );
  const players = isKnownPlayer
    ? room.players.map((candidate) =>
        candidate.id === playerId ? updated : candidate,
      )
    : [...room.players, updated];
  room.players = sortPlayers(players);

  if (updated.id === room.playerId) {
    saveName(updated.name);
  }

  return updated;
}

export function getStoredName(): string {
  return localStorage.getItem(NAME_STORAGE_KEY) ?? "";
}

async function activate(
  game: GameRecord,
  players: PlayerRecord[],
  playerId: string,
): Promise<void> {
  activeRoomId = game.id;
  room.game = game;
  room.players = sortPlayers(players);
  room.playerId = playerId;
  room.status = "ready";
  storeRoom(game.id, playerId);
  await startSync();
}

async function resetSession(): Promise<void> {
  sessionVersion++;
  await stopSync();
  activeRoomId = null;
  room.game = null;
  room.players = [];
  room.playerId = null;
  room.status = "idle";
  clearStoredRoom();
}

async function createPlayerRecord(
  gameId: string,
  name: string,
): Promise<PlayerRecord> {
  try {
    return await pb
      .collection<PlayerRecord>("soclover_players")
      .create({ game: gameId, name }, { headers: { "X-Room-Id": gameId } });
  } catch (error) {
    throw translateError(error, {
      forbidden: "game-started",
      nameTaken: true,
    });
  }
}

// Reloads and the startup restore pass null so that they neither cancel a join or leave that is still in flight nor lose their own result to one. A join leaves the key at its default, so a second click cancels the first lookup instead of creating two players.
async function listPlayers(
  gameId: string,
  requestKey?: string | null,
): Promise<PlayerRecord[]> {
  const players = await pb
    .collection<PlayerRecord>("soclover_players")
    .getFullList({
      sort: "created,id",
      headers: { "X-Room-Id": gameId },
      requestKey,
    });
  return sortPlayers(players);
}

async function startSync(): Promise<void> {
  await stopSync();
  const game = requireGame();

  unsubscribeConnect = await pb.realtime.subscribe("PB_CONNECT", () => {
    // PocketBase does not replay missed events, so every connect and reconnect needs a full read.
    void reloadRoom();
  });

  unsubscribeGame = await pb.collection<GameRecord>("soclover_games").subscribe(
    game.id,
    (event) => {
      realtimeEventVersion++;
      if (event.action !== "delete") {
        room.game = event.record;
      }
    },
    { headers: { x_room_id: game.id } },
  );

  unsubscribePlayers = await pb
    .collection<PlayerRecord>("soclover_players")
    .subscribe("*", applyPlayerEvent, { headers: { x_room_id: game.id } });
}

async function stopSync(): Promise<void> {
  const unsubscribers = [
    unsubscribeConnect,
    unsubscribeGame,
    unsubscribePlayers,
  ];
  unsubscribeConnect = null;
  unsubscribeGame = null;
  unsubscribePlayers = null;

  for (const unsubscribe of unsubscribers) {
    if (unsubscribe !== null) {
      await unsubscribe();
    }
  }
}

async function reloadRoom(): Promise<void> {
  const gameId = activeRoomId;
  if (gameId === null) {
    return;
  }

  const version = ++sessionVersion;

  while (true) {
    const eventVersionAtStart = realtimeEventVersion;
    const [game, players] = await Promise.all([
      pb
        .collection<GameRecord>("soclover_games")
        .getOne(gameId, { requestKey: null }),
      listPlayers(gameId, null),
    ]);

    if (version !== sessionVersion) {
      return;
    }

    // Events applied while the requests were in flight are newer than this snapshot, so reading again is the only safe way to apply a full state. Events keep changing the state between reads, which is what keeps the screen live even if a steady stream delays the snapshot.
    if (eventVersionAtStart !== realtimeEventVersion) {
      continue;
    }

    if (
      room.playerId !== null &&
      !players.some((candidate) => candidate.id === room.playerId)
    ) {
      await resetSession();
      return;
    }

    room.game = game;
    room.players = players;
    return;
  }
}

function applyPlayerEvent(event: RecordSubscription<PlayerRecord>): void {
  realtimeEventVersion++;

  if (event.action === "delete") {
    room.players = room.players.filter(
      (candidate) => candidate.id !== event.record.id,
    );
    if (event.record.id === room.playerId) {
      void resetSession();
    }
    return;
  }

  const otherPlayers = room.players.filter(
    (candidate) => candidate.id !== event.record.id,
  );
  room.players = sortPlayers([...otherPlayers, event.record]);
}

async function restoreStoredRoom(): Promise<void> {
  const storedRoomId = localStorage.getItem(ROOM_STORAGE_KEY);
  const storedPlayerId = localStorage.getItem(PLAYER_STORAGE_KEY);
  if (storedRoomId === null || storedPlayerId === null) {
    return;
  }

  const version = ++sessionVersion;
  room.status = "restoring";

  let game: GameRecord;
  try {
    game = await pb
      .collection<GameRecord>("soclover_games")
      .getOne(storedRoomId, { requestKey: null });
  } catch (error) {
    if (error instanceof ClientResponseError && error.status === 404) {
      if (version === sessionVersion) {
        clearStoredRoom();
        room.status = "idle";
      }
      return;
    }
    throw error;
  }

  const players = await listPlayers(storedRoomId, null);
  if (version !== sessionVersion) {
    return;
  }

  const player = players.find((candidate) => candidate.id === storedPlayerId);
  if (player === undefined) {
    clearStoredRoom();
    room.status = "idle";
    return;
  }

  activeRoomId = game.id;
  room.game = game;
  room.players = players;
  room.playerId = player.id;
  room.status = "ready";
  await startSync();
}

function translateError(
  error: unknown,
  translation: {
    notFound?: RoomFailure;
    forbidden?: RoomFailure;
    nameTaken?: boolean;
  },
): never {
  if (error instanceof ClientResponseError) {
    if (error.status === 429) {
      throw new RoomError("rate-limited");
    }
    if (
      error.status === 400 &&
      translation.nameTaken === true &&
      isUniqueNameError(error)
    ) {
      throw new RoomError("name-taken");
    }
    if (error.status === 404 && translation.notFound !== undefined) {
      throw new RoomError(translation.notFound);
    }
    if (error.status === 403 && translation.forbidden !== undefined) {
      throw new RoomError(translation.forbidden);
    }
  }
  throw error;
}

function isUniqueNameError(error: ClientResponseError): boolean {
  const fieldError = error.response?.data?.name;
  return (
    typeof fieldError === "object" &&
    fieldError !== null &&
    fieldError.code === "validation_not_unique"
  );
}

function requireGame(): GameRecord {
  if (room.game === null) {
    throw new Error("There is no room.");
  }
  return room.game;
}

function sortPlayers(players: PlayerRecord[]): PlayerRecord[] {
  return [...players].sort(comparePlayers);
}

function sortPlayersInPlace(players: PlayerRecord[]): void {
  players.sort(comparePlayers);
}

function comparePlayers(first: PlayerRecord, second: PlayerRecord): number {
  if (first.created !== second.created) {
    return first.created < second.created ? -1 : 1;
  }
  if (first.id === second.id) {
    return 0;
  }
  return first.id < second.id ? -1 : 1;
}

function saveName(name: string): void {
  localStorage.setItem(NAME_STORAGE_KEY, name);
}

function storeRoom(roomId: string, playerId: string): void {
  localStorage.setItem(ROOM_STORAGE_KEY, roomId);
  localStorage.setItem(PLAYER_STORAGE_KEY, playerId);
}

function clearStoredRoom(): void {
  localStorage.removeItem(ROOM_STORAGE_KEY);
  localStorage.removeItem(PLAYER_STORAGE_KEY);
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && activeRoomId !== null) {
    // A phone that wakes from sleep can hold a dead Server-Sent Events connection for some time before the browser reports the error, so a page that becomes visible reads the full state instead of waiting for the socket to fail.
    void reloadRoom();
  }
});

void restoreStoredRoom().catch((error: unknown) => {
  // The automatic restore has no caller that could show an error. A PocketBase failure (the server is unreachable, for example) falls back to the Join screen, and the stored room stays so the next load tries again.
  if (!(error instanceof ClientResponseError)) {
    throw error;
  }
  room.status = "idle";
});
