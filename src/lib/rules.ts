// All game rules live here as plain functions so the sync layer and every screen share one definition of dealing, checking and scoring. Nothing in this file touches Svelte or PocketBase.
import { greekCards } from "./words/el";
import { englishCards } from "./words/en";

export type Language = "en" | "el";

export const CARD_COUNT = 5;
export const SLOT_COUNT = 4;
export const FIRST_CHECK_SCORE = 6;
export const MAX_CLUE_LENGTH = 20;

// A card stores its words in clockwise order starting at the top, so the four entries are the top, right, bottom and left edges.
export const ROTATIONS = [0, 90, 180, 270] as const;
export type Rotation = (typeof ROTATIONS)[number];

// This is the single place that defines the answer orientation. Every other rotation is measured against it.
export const ANSWER_ROTATION: Rotation = 0;

export type CardIndex = 0 | 1 | 2 | 3 | 4;
export type SlotIndex = 0 | 1 | 2 | 3;
export type PlayerId = string;

export type Card = [string, string, string, string];

// The first four cards are the answer in slot order, so card i belongs in slot i. The fifth card is the decoy, which is why the answer never needs a separate list of card identities.
export type Cards = [Card, Card, Card, Card, Card];

// One clue per leaf, in the order top, right, bottom, left, the same order as the leaves around the board.
export type Clues = [string, string, string, string];

// A placement is the whole idea a cross records: which card sat in which slot, at which rotation, when the first check failed.
export interface TriedPlacement {
  slot: SlotIndex;
  card: CardIndex;
  rotation: Rotation;
}

export interface Guess {
  // The card index in each slot, or null when the slot is empty.
  slots: [
    CardIndex | null,
    CardIndex | null,
    CardIndex | null,
    CardIndex | null,
  ];
  // The order in which the remaining cards are shown in the pool.
  pool: CardIndex[];
  // The rotation of each card, indexed by card index.
  rotations: [Rotation, Rotation, Rotation, Rotation, Rotation];
  // Slots that were correct on the first check. They stay in place for the second check, so the screen must not move them.
  fixed: SlotIndex[];
  // The placements that the first check marked wrong. The mark follows the placement rather than the slot, so the crosses are computed from the current board instead of being cleared by each move.
  tried: TriedPlacement[];
  // The player holding each card at this moment, indexed by card index. Null means nobody holds it.
  holders: [
    PlayerId | null,
    PlayerId | null,
    PlayerId | null,
    PlayerId | null,
    PlayerId | null,
  ];
}

interface PlayerDeal {
  cards: Cards;
  guess: Guess;
}

type CheckAttempt = "first" | "second";

// The Greek deck is authored in uppercase, but every screen shows the cards in title case. Converting once when the deck is loaded keeps the raw list untouched and means the room always stores the words it displays, while English keeps its uppercase list.
const cardsByLanguage: Record<Language, readonly Card[]> = {
  en: englishCards,
  el: greekCards.map(titleCaseCard),
};

const CARD_INDICES: readonly CardIndex[] = [0, 1, 2, 3, 4];
const SLOT_INDICES: readonly SlotIndex[] = [0, 1, 2, 3];

const nextRotation: Record<Rotation, Rotation> = {
  0: 90,
  90: 180,
  180: 270,
  270: 0,
};

export function deal(language: Language, playerCount: number): PlayerDeal[] {
  const deck = shuffle(cardsByLanguage[language]);
  const requiredCardCount = playerCount * CARD_COUNT;

  if (requiredCardCount > deck.length) {
    throw new Error(
      `The ${language} deck has ${deck.length} cards, but ${playerCount} players need ${requiredCardCount}.`,
    );
  }

  const deals: PlayerDeal[] = [];
  for (let playerIndex = 0; playerIndex < playerCount; playerIndex++) {
    const offset = playerIndex * CARD_COUNT;
    const playerCards = deck
      .slice(offset, offset + CARD_COUNT)
      .map(turnDeckCard);
    deals.push({
      cards: [
        playerCards[0],
        playerCards[1],
        playerCards[2],
        playerCards[3],
        playerCards[4],
      ],
      guess: createInitialGuess(),
    });
  }
  return deals;
}

// Only the card index and the rotation decide correctness. A correct card turned away from the answer orientation is not correct.
export function check(guess: Guess): SlotIndex[] {
  return SLOT_INDICES.filter((slot) => {
    const cardIndex = guess.slots[slot];
    if (cardIndex === null) {
      return false;
    }
    return cardIndex === slot && guess.rotations[cardIndex] === ANSWER_ROTATION;
  });
}

export function scoreCheck(guess: Guess, attempt: CheckAttempt): number {
  const correctCount = check(guess).length;
  if (attempt === "first") {
    // A failed first check scores nothing because the team gets a second try. Only the second check pays per correct card.
    return correctCount === SLOT_COUNT ? FIRST_CHECK_SCORE : 0;
  }
  return correctCount;
}

export function rotateCardClockwise(rotation: Rotation): Rotation {
  return nextRotation[rotation];
}

// A card can come from the pool or from another slot. A full target slot hands its card to the source: back to the pool, or into the slot that the moved card left. Fixed slots never take part, because the first check has already locked them.
export function placeCard(
  guess: Guess,
  cardIndex: CardIndex,
  slotIndex: SlotIndex,
): Guess {
  if (guess.fixed.includes(slotIndex)) {
    return guess;
  }

  const sourceSlot = findCardSlot(guess, cardIndex);
  if (sourceSlot !== null && guess.fixed.includes(sourceSlot)) {
    return guess;
  }
  if (sourceSlot === null && !guess.pool.includes(cardIndex)) {
    return guess;
  }

  if (sourceSlot === slotIndex) {
    return clearCardHolders(guess, [cardIndex]);
  }

  const slots = copySlots(guess.slots);
  const pool = guess.pool.filter((candidate) => candidate !== cardIndex);
  const displaced = slots[slotIndex];

  slots[slotIndex] = cardIndex;
  if (sourceSlot !== null) {
    slots[sourceSlot] = null;
  }
  if (displaced !== null) {
    if (sourceSlot !== null) {
      slots[sourceSlot] = displaced;
    } else {
      pool.push(displaced);
    }
  }

  const clearedIndices: CardIndex[] =
    displaced === null ? [cardIndex] : [cardIndex, displaced];
  return {
    ...guess,
    slots,
    pool,
    holders: clearHolders(guess.holders, clearedIndices),
  };
}

// Returning a card that is already in the pool only clears its holder, so a drop on the pool still ends the hold.
export function returnCardToPool(guess: Guess, cardIndex: CardIndex): Guess {
  const sourceSlot = findCardSlot(guess, cardIndex);
  const inPool = guess.pool.includes(cardIndex);

  if (sourceSlot === null && !inPool) {
    return guess;
  }
  if (sourceSlot !== null && guess.fixed.includes(sourceSlot)) {
    return guess;
  }

  const slots = copySlots(guess.slots);
  if (sourceSlot !== null) {
    slots[sourceSlot] = null;
  }
  const pool = inPool ? guess.pool : [...guess.pool, cardIndex];

  return {
    ...guess,
    slots,
    pool,
    holders: clearHolders(guess.holders, [cardIndex]),
  };
}

export function turnCard(guess: Guess, cardIndex: CardIndex): Guess {
  const sourceSlot = findCardSlot(guess, cardIndex);
  const inPool = guess.pool.includes(cardIndex);

  if (sourceSlot === null && !inPool) {
    return guess;
  }
  if (sourceSlot !== null && guess.fixed.includes(sourceSlot)) {
    return guess;
  }

  const rotations = copyRotations(guess.rotations);
  rotations[cardIndex] = rotateCardClockwise(rotations[cardIndex]);

  return {
    ...guess,
    rotations,
    holders: clearHolders(guess.holders, [cardIndex]),
  };
}

export function setCardHolder(
  guess: Guess,
  cardIndex: CardIndex,
  holder: PlayerId | null,
): Guess {
  const holders = copyHolders(guess.holders);
  holders[cardIndex] = holder;
  return { ...guess, holders };
}

// A cross marks an idea the team already tried, so it belongs to the exact placement rather than to the slot. The crosses appear again whenever a card returns to the slot and rotation that the first check saw, which is why nothing needs to be cleared when a card moves or turns.
export function triedSlots(guess: Guess): SlotIndex[] {
  return guess.tried
    .filter(
      (placement) =>
        guess.slots[placement.slot] === placement.card &&
        guess.rotations[placement.card] === placement.rotation,
    )
    .map((placement) => placement.slot);
}

// A check ends the attempt, so a card that a teammate is still holding must not stay held after the same write.
export function releaseAllHolders(guess: Guess): Guess {
  return { ...guess, holders: [null, null, null, null, null] };
}

// The first check locks the cards that are already right and records the rest as tried, leaving every card where it is so the team can see what missed and decide what to change. The fixed slots get a tick because they are right now, so only the other placements are worth remembering.
export function applyFirstCheck(guess: Guess): Guess {
  const fixed = check(guess);
  const fixedSlots = new Set(fixed);

  return {
    ...guess,
    fixed: [...fixed],
    tried: findTriedPlacements(guess, fixedSlots),
    holders: [null, null, null, null, null],
  };
}

// A phone keyboard can leave a trailing space, and a space alone is not a clue. Trimming on save means a reload and the lock check agree about which leaves are filled.
export function trimClues(clues: Clues): Clues {
  return [clues[0].trim(), clues[1].trim(), clues[2].trim(), clues[3].trim()];
}

// Shows a word with one capital first letter and the rest lowercase, for both Greek deck words and saved clues. Lowercasing the whole word before uppercasing the first code point lets the final-sigma rule see the real end of the word, so ΏΣ becomes Ώς rather than Ώσ. Plain toUpperCase keeps the tonos (ά becomes Ά), while the Greek locale would strip it. The first character is taken by code point so a letter outside the basic plane is not split.
export function titleCaseWord(word: string): string {
  const characters = Array.from(word.toLowerCase());
  if (characters.length === 0) {
    return word;
  }
  return characters[0].toUpperCase() + characters.slice(1).join("");
}

// Clue saving and card dealing use the same rule: Greek is title-cased, English is left as it is. The owner chose the room language rather than the clue's script, so in a Greek room a Latin clue changes too (NewYork becomes Newyork), and a hyphenated clue keeps only its first capital. Trim first so the case change never keeps surrounding whitespace.
export function normaliseClues(clues: Clues, language: Language): Clues {
  const trimmed = trimClues(clues);
  if (language !== "el") {
    return trimmed;
  }
  return [
    titleCaseWord(trimmed[0]),
    titleCaseWord(trimmed[1]),
    titleCaseWord(trimmed[2]),
    titleCaseWord(trimmed[3]),
  ];
}

// A So Clover clue is one word, and a hyphen joins a compound instead of splitting it, so only whitespace inside the clue makes it invalid. Leading and trailing whitespace is a keyboard artefact that trimClues already removes on save, which is why the check trims before looking for whitespace. An empty clue is not valid either, so the lock counter can use this one rule.
export function isValidClue(clue: string): boolean {
  const trimmed = clue.trim();
  return trimmed !== "" && !/\s/.test(trimmed);
}

// Counts the clues that saveClues would store as non-empty and that the lock accepts, so the button and the saved record cannot disagree.
export function countValidClues(clues: Clues): number {
  return trimClues(clues).filter((clue) => isValidClue(clue)).length;
}

function findCardSlot(guess: Guess, cardIndex: CardIndex): SlotIndex | null {
  for (const slotIndex of SLOT_INDICES) {
    if (guess.slots[slotIndex] === cardIndex) {
      return slotIndex;
    }
  }
  return null;
}

function clearCardHolders(guess: Guess, cardIndices: CardIndex[]): Guess {
  return {
    ...guess,
    holders: clearHolders(guess.holders, cardIndices),
  };
}

// A placement is only worth remembering if the first check saw a card there. An empty slot has no rotation to compare against later, and a fixed slot is right, so neither needs a cross.
function findTriedPlacements(
  guess: Guess,
  fixedSlots: ReadonlySet<SlotIndex>,
): TriedPlacement[] {
  const tried: TriedPlacement[] = [];
  for (const slotIndex of SLOT_INDICES) {
    const cardIndex = guess.slots[slotIndex];
    if (cardIndex === null || fixedSlots.has(slotIndex)) {
      continue;
    }
    tried.push({
      slot: slotIndex,
      card: cardIndex,
      rotation: guess.rotations[cardIndex],
    });
  }
  return tried;
}

function clearHolders(
  holders: Guess["holders"],
  cardIndices: CardIndex[],
): Guess["holders"] {
  const next = copyHolders(holders);
  for (const cardIndex of cardIndices) {
    next[cardIndex] = null;
  }
  return next;
}

function copySlots(slots: Guess["slots"]): Guess["slots"] {
  return [slots[0], slots[1], slots[2], slots[3]];
}

function copyRotations(rotations: Guess["rotations"]): Guess["rotations"] {
  return [rotations[0], rotations[1], rotations[2], rotations[3], rotations[4]];
}

function copyHolders(holders: Guess["holders"]): Guess["holders"] {
  return [holders[0], holders[1], holders[2], holders[3], holders[4]];
}

// The deck always lists the alphabetically first word on top, so every card would share the same shape of answer. A random cyclic turn of the four words hides that while keeping their order around the card.
function turnDeckCard(card: Card): Card {
  const offset = Math.floor(Math.random() * card.length);
  return [
    card[offset],
    card[(offset + 1) % card.length],
    card[(offset + 2) % card.length],
    card[(offset + 3) % card.length],
  ];
}

function titleCaseCard(card: Card): Card {
  return [
    titleCaseWord(card[0]),
    titleCaseWord(card[1]),
    titleCaseWord(card[2]),
    titleCaseWord(card[3]),
  ];
}

function createInitialGuess(): Guess {
  const rotations = CARD_INDICES.map(() => randomItem(ROTATIONS));
  return {
    slots: [null, null, null, null],
    pool: shuffle(CARD_INDICES),
    rotations: [
      rotations[0],
      rotations[1],
      rotations[2],
      rotations[3],
      rotations[4],
    ],
    fixed: [],
    tried: [],
    holders: [null, null, null, null, null],
  };
}

function randomItem<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function shuffle<T>(items: readonly T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [
      shuffled[swapIndex],
      shuffled[index],
    ];
  }
  return shuffled;
}
