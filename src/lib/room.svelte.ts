// This module is the only place that talks to PocketBase and the room's localStorage keys. The install prompt module keeps its own dismissal flag. Screens read the reactive room state and call the functions here instead of building requests themselves.
import PocketBase, {
  ClientResponseError,
  type RecordSubscription,
} from "pocketbase";
import { pocketBaseUrl } from "./config";
import { PlayerWriteQueue } from "./playerWrites";
import { parseRoomCode } from "./roomCode";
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

// A player of the current round. Having cards is what the round lists use to tell a round player from someone who joined after the deal, and every screen that shows a clover needs those cards.
export type RoundPlayer = PlayerRecord & { cards: Cards };

// The code is deliberately missing because the server rejects a game update that submits it.
type GameUpdate = Partial<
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

// The guess_state the move was computed in travels beside the body rather than in it: the update rule reads it from a header, and no column holds it.
interface PlayerWrite {
  change: PlayerUpdate;
  /** Null for a write that either sets guess_state itself or leaves guess alone, because the rule exempts both. */
  expectedGuessState: GuessState | "" | null;
}

// The board game says 3 to 6 players, but nothing in this app needs that cap, and the owner saw no reason to turn a bigger group away. 16 is where the results screen still fits a two-digit team score (16 × 6 = 96), and playerColours has exactly 16 entries, so a higher limit needs layout work and more colours.
export const PLAYER_LIMIT = 16;

type RoomFailure =
  | "unknown-code"
  | "room-full"
  | "name-exists"
  | "rate-limited"
  | "name-taken"
  | "connection";

const FAILURE_MESSAGES: Record<RoomFailure, string> = {
  "unknown-code": "No room has that code.",
  "room-full": `This room already has ${PLAYER_LIMIT} players.`,
  // The join screen turns this one into a confirmation, so the message is only the fallback for a caller that shows the error directly.
  "name-exists": "That name is already in this room.",
  "rate-limited": "Too many attempts. Wait a minute and try again.",
  "name-taken": "That name was just taken. Try again.",
  connection:
    "Could not reach the server. Check your connection and try again.",
};

export class RoomError extends Error {
  readonly failure: RoomFailure;

  constructor(failure: RoomFailure) {
    super(FAILURE_MESSAGES[failure]);
    this.name = "RoomError";
    this.failure = failure;
  }
}

type RoomStatus = "idle" | "restoring" | "ready";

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
  // A save whose write failed or was refused, and whose follow-up read also failed, leaves the preview ahead of the server with no way to know the stored record. Those records stay listed here until a server record arrives, so the gate below keeps the room from acting on them and the screen can offer a retry.
  unconfirmedPlayerIds = $state.raw<readonly string[]>([]);
  // Changes whenever a write queue finishes, including the read after a failed save. The screen's automatic advance reads queue state outside the reactive graph, so it needs a reactive marker to run again once a gate it saw closed has opened.
  settledSaveCount = $state(0);

  get localPlayer(): PlayerRecord | null {
    return (
      this.players.find((candidate) => candidate.id === this.playerId) ?? null
    );
  }

  get hasUnconfirmedSaves(): boolean {
    return this.unconfirmedPlayerIds.length > 0;
  }

  isPlayerUnconfirmed(playerId: string): boolean {
    return this.unconfirmedPlayerIds.includes(playerId);
  }

  // A player who joins while Start game writes the deals has no cards and takes no part in the round. Every phase that plays the round reads this list so that player neither holds a lock nor takes a turn.
  get roundPlayers(): RoundPlayer[] {
    return this.players.filter(
      (player): player is RoundPlayer => player.cards !== null,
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
// A write response changes the screen without a realtime event. A reload that started before it would otherwise apply the older snapshot over the newer value. A save that becomes unconfirmed uses the same guard, because a snapshot that started before that save must not settle it.
let writeResponseVersion = 0;
// sessionVersion changes on every reload as well, so a write cannot use it to tell whether its own session still exists. This identity changes only when a session starts or ends.
let sessionIdentity = 0;
// True while startSync's awaited snapshot is in flight. A reconnect or visibility change during that window must make the snapshot read again instead of starting a second, unawaited read that would supersede it.
let initialSyncPending = false;

// One ordered write queue per player record. The local preview is already on screen, so a queue keeps this client's absolute writes from overtaking each other.
const playerWriteQueues = new Map<
  string,
  PlayerWriteQueue<PlayerWrite, PlayerRecord>
>();

// A counter per record lets a post-drain read notice that a preview or a realtime event supplied newer state while the read was in flight.
const playerStateVersions = new Map<string, number>();

export async function createRoom(
  name: string,
  language: Language,
): Promise<void> {
  const trimmedName = name.trim();
  saveName(trimmedName);
  await resetSession();

  try {
    const game = await pb.collection<GameRecord>("soclover_games").create({
      language,
      phase: "lobby",
      current_index: 0,
    });
    const player = await createPlayerRecord(game.id, trimmedName);

    await activate(game, [player], player.id);
  } catch (error) {
    throw translateConnectionError(error);
  }
}

// A name that matches an existing player may belong to somebody else, so a first attempt fails with "name-exists" and only a second call with joinExisting takes over that record. Restoring a stored player id never comes through here, because that path already knows which record it owns on this device.
export async function joinRoom(
  code: string,
  name: string,
  options: { joinExisting?: boolean } = {},
): Promise<void> {
  const trimmedName = name.trim();
  const normalizedCode = code.trim().toUpperCase();
  saveName(trimmedName);
  await resetSession();

  let game: GameRecord;
  try {
    try {
      game = await pb
        .collection<GameRecord>("soclover_games")
        .getFirstListItem(
          pb.filter("code = {:code}", { code: normalizedCode }),
          {
            headers: { "X-Room-Code": normalizedCode },
          },
        );
    } catch (error) {
      throw translateError(error, { notFound: "unknown-code" });
    }

    const players = await listPlayers(game.id);
    let player = players.find((candidate) => candidate.name === trimmedName);

    if (player !== undefined) {
      if (options.joinExisting !== true) {
        throw new RoomError("name-exists");
      }
    } else {
      // Watchers count toward the limit, so a room that already holds PLAYER_LIMIT records turns away every new name even mid-game.
      if (players.length >= PLAYER_LIMIT) {
        throw new RoomError("room-full");
      }
      // A name may join after the deal. The new record has no cards, and roundPlayers leaves it out of the round until Start game deals again after Play again.
      player = await createPlayerRecord(game.id, trimmedName);
      players.push(player);
      sortPlayersInPlace(players);
    }

    await activate(game, players, player.id);
  } catch (error) {
    throw translateConnectionError(error);
  }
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

// Removing another player keeps this session, unlike leaveRoom. The delete event from the server removes the row here and on every other client, and ends the session of the player who was removed.
export async function removePlayer(playerId: string): Promise<void> {
  const game = requireGame();
  await pb
    .collection<PlayerRecord>("soclover_players")
    .delete(playerId, { headers: { "X-Room-Id": game.id } });
}

// The expected phase and index are the ones the caller based its decision on, not whatever the reactive room holds when the request leaves. The update rule accepts the write only while the stored game still shows them, so a request that arrives after the room moved on changes nothing.
export async function updateGame(
  change: GameUpdate,
  expected: Pick<GameRecord, "phase" | "current_index">,
): Promise<void> {
  const game = requireGame();
  const identity = sessionIdentity;
  let updated: GameRecord;
  try {
    // Overlapping writes are settled by the update rule, not by the SDK. PocketBase would otherwise cancel an earlier write that is still in flight, which turns a harmless race into a failed action.
    updated = await pb
      .collection<GameRecord>("soclover_games")
      .update(game.id, change, {
        headers: {
          "X-Expected-Phase": expected.phase,
          "X-Expected-Index": String(expected.current_index),
        },
        requestKey: null,
      });
  } catch (error) {
    // A 404 here is usually a rejected compare-and-set, but the cleanup job can also remove the game between the caller's read and this write. The reload settles both cases: it applies the stored game, or ends the session when the game is gone, and its version counters stop an older read from rolling the room back over a newer realtime event or write.
    if (!(error instanceof ClientResponseError) || error.status !== 404) {
      throw error;
    }
    await reloadRoom();
    return;
  }
  // A leave can finish while this write is on the wire, and the response must not put a room back on the Join screen.
  if (identity === sessionIdentity) {
    room.game = updated;
    writeResponseVersion++;
  }
}

// The preview is applied before the request, so a tap or a drop never waits for the network. The queue below then keeps this client's writes in order while the preview stays ahead.
export function updatePlayer(
  playerId: string,
  change: PlayerUpdate,
  options: { expectedGuessState?: GuessState | ""; preview?: boolean } = {},
): Promise<PlayerRecord | null> {
  // A check ends the clover, so its preview would show the marks, the answer toggle, the score and the next-clover dialog before the server has accepted the check. A refused check would then reveal a result the room does not have, so that write waits for the response instead.
  if (options.preview !== false) {
    previewPlayerUpdate(playerId, change);
  }
  return getPlayerWriteQueue(playerId).enqueue({
    change,
    expectedGuessState: options.expectedGuessState ?? null,
  });
}

// Phase changes must not overtake the player writes that justify them, or a failed lock or check would already have moved the room on. A record whose save the server never confirmed counts as pending too: its preview may show a lock or a check that the stored record does not have.
export function hasPendingPlayerWrites(playerId?: string): boolean {
  if (playerId !== undefined) {
    return (
      isPlayerWritePending(playerWriteQueues.get(playerId)) ||
      room.isPlayerUnconfirmed(playerId)
    );
  }
  if (room.hasUnconfirmedSaves) {
    return true;
  }
  for (const queue of playerWriteQueues.values()) {
    if (isPlayerWritePending(queue)) {
      return true;
    }
  }
  return false;
}

// A queue that is reading the stored record after a failed write is still settling. Its preview may show a discarded state, such as the "done" of a check that never saved, so a phase change must not overtake it.
function isPlayerWritePending(
  queue: PlayerWriteQueue<PlayerWrite, PlayerRecord> | undefined,
): boolean {
  return queue !== undefined && (queue.busy || queue.refreshing);
}

function previewPlayerUpdate(playerId: string, change: PlayerUpdate): void {
  bumpPlayerStateVersion(playerId);
  room.players = room.players.map((player) =>
    player.id === playerId
      ? { ...player, ...change, updated: new Date().toISOString() }
      : player,
  );
}

function getPlayerWriteQueue(
  playerId: string,
): PlayerWriteQueue<PlayerWrite, PlayerRecord> {
  const existing = playerWriteQueues.get(playerId);
  if (existing !== undefined) {
    return existing;
  }

  // The queue outlives a leave until its last write returns, so it keeps the session that created it and drops results from an older one.
  const identity = sessionIdentity;
  const queue = new PlayerWriteQueue<PlayerWrite, PlayerRecord>({
    write: (queued) => writePlayerRecord(playerId, queued),
    // A merged write is one save, so the body can carry a check together with moves made after it. The check moved the state on from the attempt it was computed in, and the server still holds that attempt, so the header must name the older change's expected state. The newer move's expected state is the state after the check, which the server has not stored yet, and sending it would make the rule reject the whole save.
    merge: (pending, next) => ({
      change:
        pending === null ? next.change : { ...pending.change, ...next.change },
      expectedGuessState:
        pending !== null && pending.change.guess_state !== undefined
          ? (pending.expectedGuessState ?? next.expectedGuessState ?? null)
          : (next.expectedGuessState ?? pending?.expectedGuessState ?? null),
    }),
    // The compare-and-set rule refuses a move that was computed before a check ended the try. That is the expected outcome of a stale tap, not a failure to report.
    isRefusal: (queued, error) =>
      queued.expectedGuessState !== null && isRejectedWrite(error),
    // A delete event removes this queue and the player row, so a write response that arrives afterwards must not put the player back on screen.
    apply: (record) => {
      if (
        identity === sessionIdentity &&
        playerWriteQueues.get(playerId) === queue
      ) {
        applyServerPlayer(record);
      }
    },
    onDrain: ({ skippedEvent, error }) => {
      if (
        identity !== sessionIdentity ||
        playerWriteQueues.get(playerId) !== queue
      ) {
        return;
      }
      // A failed or refused save leaves the preview ahead of the server and the stored record unknown. A skipped event means another player changed the record while the queue was busy, so the read only refreshes the view. Both cases need one read.
      if (error !== null || skippedEvent) {
        return refreshPlayerAfterWrites(playerId, error !== null);
      }
    },
    onSettled: () => {
      if (identity === sessionIdentity) {
        room.settledSaveCount++;
      }
    },
  });
  playerWriteQueues.set(playerId, queue);
  return queue;
}

async function writePlayerRecord(
  playerId: string,
  queued: PlayerWrite,
): Promise<PlayerRecord> {
  const game = requireGame();
  const headers: Record<string, string> = { "X-Room-Id": game.id };
  // The header, not a body field, carries the state the move was based on. The update rule compares it with the stored row, so a move that lands after a check leaves the board alone.
  if (queued.expectedGuessState !== null) {
    headers["X-Expected-Guess-State"] = queued.expectedGuessState;
  }
  // The queue already orders this client's writes, and two players may act at the same moment. Last write wins, so the SDK must not cancel the earlier request of the same record.
  return pb
    .collection<PlayerRecord>("soclover_players")
    .update(playerId, queued.change, { headers, requestKey: null });
}

// A 404 from a player update is usually a rule refusal rather than a missing row: a delete ends the session, so no other path removes the record underneath a queued write. The cleanup job can delete the whole room mid-write, but then its cascade delete event or the next reload ends the session, so this 404 needs no special case here.
function isRejectedWrite(error: unknown): boolean {
  return error instanceof ClientResponseError && error.status === 404;
}

function applyServerPlayer(incoming: PlayerRecord): void {
  const record = withGuessDefaults(incoming);
  // A write can finish after a leave or a new room starts, and that record must not join the new state.
  if (activeRoomId === null || record.game !== activeRoomId) {
    return;
  }

  // The record is the server's, so whatever the preview showed for this player is settled now.
  clearUnconfirmedPlayer(record.id);
  bumpPlayerStateVersion(record.id);
  writeResponseVersion++;
  const isKnownPlayer = room.players.some(
    (candidate) => candidate.id === record.id,
  );
  const players = isKnownPlayer
    ? room.players.map((candidate) =>
        candidate.id === record.id ? record : candidate,
      )
    : [...room.players, record];
  room.players = sortPlayers(players);

  if (record.id === room.playerId) {
    saveName(record.name);
  }
}

// Reads the stored record so the preview returns to the server state. A save that failed or was refused is unconfirmed from that moment, before the read answers, so the board stops taking edits for the whole reconciliation instead of only when the read fails. The read clears that state when it applies; a read that fails leaves it in place for the screen's Retry.
async function refreshPlayerAfterWrites(
  playerId: string,
  uncertainSave: boolean,
): Promise<void> {
  const identity = sessionIdentity;
  const version = playerStateVersions.get(playerId) ?? 0;

  if (uncertainSave) {
    markPlayerUnconfirmed(playerId);
  }

  const queue = playerWriteQueues.get(playerId);
  if (queue?.busy === true) {
    // A new local change has taken over the record. Its own drain will read the server again.
    queue.markEventSkipped();
    return;
  }

  try {
    const game = requireGame();
    const record = await pb
      .collection<PlayerRecord>("soclover_players")
      .getOne(playerId, {
        headers: { "X-Room-Id": game.id },
        requestKey: null,
      });

    if (identity !== sessionIdentity) {
      return;
    }

    const currentQueue = playerWriteQueues.get(playerId);
    if (isStaleRead(playerId, version)) {
      if (currentQueue?.busy === true) {
        currentQueue.markEventSkipped();
      }
      return;
    }

    applyServerPlayer(record);
  } catch (error) {
    if (!uncertainSave || identity !== sessionIdentity) {
      // A refresh that nobody is waiting on can fail quietly: the write error already reached its caller, and a later event or reload reads again.
      return;
    }
    // A missing record cannot be confirmed again, so the record stays unconfirmed until a read settles it. The delete event normally removes it first; this reload also covers a delete that no event reached us for, and it ends the session if the whole room is gone. It is awaited rather than fired off, because returning before it finishes would lift the gate while the stored room is still unknown, and a failed reload must leave the record blocked.
    if (
      error instanceof ClientResponseError &&
      error.status === 404 &&
      !isStaleRead(playerId, version)
    ) {
      try {
        await reloadRoom();
      } catch {
        // The room could not be read either. The record stays unconfirmed, so the screen keeps offering Retry.
      }
    }
  }
}

// A read answers for the record as it stood when the read started. A newer local change, a newer server record or a delete has moved past it, so even a missing record says nothing about the current state.
function isStaleRead(playerId: string, version: number): boolean {
  return (
    playerWriteQueues.get(playerId)?.busy === true ||
    (playerStateVersions.get(playerId) ?? 0) !== version ||
    !room.players.some((player) => player.id === playerId)
  );
}

// A retry reads every unconfirmed record again. It reports whether the records it tried are settled now, so the notice can say that the room could not be reached instead of looking as though the tap did nothing.
export async function retryUnconfirmedSaves(): Promise<boolean> {
  const playerIds = [...room.unconfirmedPlayerIds];
  await Promise.all(
    playerIds.map((playerId) => refreshPlayerAfterWrites(playerId, true)),
  );
  return playerIds.every((playerId) => !room.isPlayerUnconfirmed(playerId));
}

function markPlayerUnconfirmed(playerId: string): void {
  if (room.unconfirmedPlayerIds.includes(playerId)) {
    return;
  }
  room.unconfirmedPlayerIds = [...room.unconfirmedPlayerIds, playerId];
  // Recovery starts here. A room snapshot that started earlier may be older than the state this save was based on, and applying it would replace the board and clear this mark, so the reload guard must make that snapshot read again.
  writeResponseVersion++;
}

function clearUnconfirmedPlayer(playerId: string): void {
  if (!room.unconfirmedPlayerIds.includes(playerId)) {
    return;
  }
  room.unconfirmedPlayerIds = room.unconfirmedPlayerIds.filter(
    (candidate) => candidate !== playerId,
  );
}

function bumpPlayerStateVersion(playerId: string): void {
  playerStateVersions.set(
    playerId,
    (playerStateVersions.get(playerId) ?? 0) + 1,
  );
}

export function getStoredName(): string {
  return localStorage.getItem(NAME_STORAGE_KEY) ?? "";
}

async function activate(
  game: GameRecord,
  players: PlayerRecord[],
  playerId: string,
): Promise<void> {
  const identity = ++sessionIdentity;
  activeRoomId = game.id;
  room.game = game;
  room.players = sortPlayers(players);
  room.playerId = playerId;
  storeRoom(game.id, playerId);

  try {
    await startSync();
  } catch (error) {
    // A failed first sync would otherwise leave a half-joined room on the Join screen and in storage. The screen keeps its fields while the room state goes back to idle, so the failure is shown and a retry starts clean.
    await resetSession();
    throw error;
  }

  // A reload during the first sync can end the session, for example when the cleanup job removed the room, so only a session that still belongs to this activation becomes ready.
  if (identity !== sessionIdentity) {
    return;
  }

  room.status = "ready";
}

async function resetSession(): Promise<void> {
  sessionVersion++;
  sessionIdentity++;
  // Start the teardown before clearing the room, so a failed unsubscribe cannot leave a room on screen after its session has ended.
  const stopped = stopSync();
  activeRoomId = null;
  playerWriteQueues.clear();
  playerStateVersions.clear();
  room.unconfirmedPlayerIds = [];
  room.game = null;
  room.players = [];
  room.playerId = null;
  room.status = "idle";
  clearStoredRoom();
  await stopped;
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
    throw translateError(error, { nameTaken: true });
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
  return sortPlayers(players.map(withGuessDefaults));
}

// PocketBase stores guess as JSON and hands back whatever was written. A game that was in progress before tried placements existed has no tried list, and the screen reads it for every board, so the list is filled in as the record arrives. A clover already past its first check shows no crosses until the next round, because the placements it saw were never saved.
function withGuessDefaults(player: PlayerRecord): PlayerRecord {
  if (player.guess === null) {
    return player;
  }
  return {
    ...player,
    guess: { ...player.guess, tried: player.guess.tried ?? [] },
  };
}

async function startSync(): Promise<void> {
  // Cover the whole setup, including the teardown before the new subscriptions, so a visibility change cannot start a read that races the one this function awaits.
  initialSyncPending = true;
  try {
    await stopSync();
    const identity = sessionIdentity;
    const game = requireGame();

    // The first PB_CONNECT belongs to the connection that the awaited read below snapshots. A reconnect while that read is pending must make it read again, not start a second, unawaited read that would supersede the awaited one.
    await pb.realtime.subscribe("PB_CONNECT", () => {
      if (initialSyncPending) {
        realtimeEventVersion++;
        return;
      }
      void reloadRoom();
    });

    await pb.collection<GameRecord>("soclover_games").subscribe(
      game.id,
      (event) => {
        realtimeEventVersion++;
        if (event.action !== "delete") {
          room.game = event.record;
        }
      },
      { headers: { x_room_id: game.id } },
    );

    await pb
      .collection<PlayerRecord>("soclover_players")
      .subscribe("*", applyPlayerEvent, { headers: { x_room_id: game.id } });

    // While the SDK is in reconnect backoff, subscribe resolves without establishing a connection. A resolved subscribe is therefore not proof of a live room, so the retry must fail here rather than show a ready room.
    if (!pb.realtime.isConnected) {
      throw new RoomError("connection");
    }

    // A change can land after the join read but before the subscriptions are active, and PocketBase does not replay missed events. One read after every subscription closes that gap.
    await reloadRoom();

    // reloadRoom ends the session when the game or the local player is gone. That is a deliberate end, not a connection failure, so leave it to the caller.
    if (identity !== sessionIdentity) {
      return;
    }

    // The connection can drop while the snapshot is read. The room must not become ready on a client that is no longer connected.
    if (!pb.realtime.isConnected) {
      throw new RoomError("connection");
    }
  } finally {
    initialSyncPending = false;
  }
}

// One call clears every listener, including one left behind by a subscribe that rejected after registering it, so no handles need storing.
async function stopSync(): Promise<void> {
  await pb.realtime.unsubscribe();
}

// A 404 means the cleanup job removed the game, and that is a normal end of the room rather than a failure, so the read reports the absence instead of throwing.
async function getGameOrNull(gameId: string): Promise<GameRecord | null> {
  try {
    return await pb
      .collection<GameRecord>("soclover_games")
      .getOne(gameId, { requestKey: null });
  } catch (error) {
    if (error instanceof ClientResponseError && error.status === 404) {
      return null;
    }
    throw error;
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
    const writeVersionAtStart = writeResponseVersion;
    // The game and the players are separate records with no shared snapshot. Reading the game before and after the players rejects a player list taken before a deal or a phase change, which would otherwise mix two moments of the room. The phase and the index are compared as well as the timestamp, because the timestamp has millisecond precision and two writes can share one value. The second read is the one that is applied. A stream of changes can keep this loop going, but events keep the screen live in the meantime.
    const gameBefore = await getGameOrNull(gameId);
    const players = gameBefore === null ? [] : await listPlayers(gameId, null);
    const gameAfter = gameBefore === null ? null : await getGameOrNull(gameId);

    if (version !== sessionVersion) {
      return;
    }

    // The cleanup job deletes a room that sat unchanged for two days, and the cascade removes its players. A phone that reconnects or wakes from sleep after that delete must return to the Join screen instead of staying on a room that no longer exists.
    if (gameBefore === null || gameAfter === null) {
      await resetSession();
      return;
    }

    // Events or local write responses applied while the reads were in flight are newer than this snapshot, so reading again is the only safe way to apply a full state.
    if (
      eventVersionAtStart !== realtimeEventVersion ||
      writeVersionAtStart !== writeResponseVersion ||
      gameBefore.updated !== gameAfter.updated ||
      gameBefore.phase !== gameAfter.phase ||
      gameBefore.current_index !== gameAfter.current_index
    ) {
      continue;
    }

    if (
      room.playerId !== null &&
      !players.some((candidate) => candidate.id === room.playerId)
    ) {
      await resetSession();
      return;
    }

    room.game = gameAfter;
    room.players = mergeServerPlayers(players);
    // The read is the whole room, so a record it did not return no longer exists and cannot stay unconfirmed.
    room.unconfirmedPlayerIds = room.unconfirmedPlayerIds.filter((playerId) =>
      players.some((player) => player.id === playerId),
    );
    return;
  }
}

function mergeServerPlayers(players: PlayerRecord[]): PlayerRecord[] {
  return players.map((serverPlayer) => {
    const queue = playerWriteQueues.get(serverPlayer.id);
    if (queue?.busy === true) {
      // A snapshot read while a local write is queued is already older than the preview, so keep the preview and read the record again once the queue drains.
      queue.markEventSkipped();
      return (
        room.players.find((candidate) => candidate.id === serverPlayer.id) ??
        serverPlayer
      );
    }

    // The read replaces the preview with the server record, which settles any save the server never confirmed.
    clearUnconfirmedPlayer(serverPlayer.id);
    bumpPlayerStateVersion(serverPlayer.id);
    return serverPlayer;
  });
}

function applyPlayerEvent(event: RecordSubscription<PlayerRecord>): void {
  realtimeEventVersion++;

  if (event.action === "delete") {
    playerWriteQueues.delete(event.record.id);
    playerStateVersions.delete(event.record.id);
    clearUnconfirmedPlayer(event.record.id);
    room.players = room.players.filter(
      (candidate) => candidate.id !== event.record.id,
    );
    if (event.record.id === room.playerId) {
      void resetSession();
    }
    return;
  }

  const queue = playerWriteQueues.get(event.record.id);
  if (queue?.busy === true) {
    // This event describes an older state than the local preview, and replaying it would make a turning card step back.
    queue.markEventSkipped();
    return;
  }

  applyServerPlayer(event.record);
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

  // A phone that played last week restores the stored room, but an invitation link must win over it. A room that the cleanup job deleted was already cleared by the read above, so only the code in the link can tell that the stored room is the wrong one.
  const invitationCode = parseRoomCode(window.location.hash);
  if (
    version === sessionVersion &&
    invitationCode !== null &&
    invitationCode !== game.code
  ) {
    await resetSession();
    return;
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

  sessionIdentity++;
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
  }
  throw error;
}

// PocketBase wraps a failed fetch as status 0. An abort (a newer request cancelled this one) also has status 0 but is not a connection failure, so it stays with the caller.
function translateConnectionError(error: unknown): never {
  if (
    error instanceof ClientResponseError &&
    error.status === 0 &&
    !error.isAbort
  ) {
    throw new RoomError("connection");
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
    if (initialSyncPending) {
      realtimeEventVersion++;
      return;
    }
    void reloadRoom();
  }
});

void restoreStoredRoom().catch((error: unknown) => {
  // The automatic restore has no caller that could show an error. A connection failure (the server is unreachable, for example) falls back to the Join screen, and the stored room stays so the next load tries again.
  if (
    !(error instanceof ClientResponseError) &&
    !(error instanceof RoomError && error.failure === "connection")
  ) {
    throw error;
  }
  room.status = "idle";
});
