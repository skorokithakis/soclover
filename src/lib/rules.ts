// All game rules live here as plain functions so the sync layer and every screen share one definition of dealing, checking and scoring. Nothing in this file touches Svelte or PocketBase.
import { greekWords } from "./words/el";
import { englishWords } from "./words/en";

export type Language = "en" | "el";

export const WORDS_PER_CARD = 4;
export const CARD_COUNT = 5;
export const SLOT_COUNT = 4;
export const FIRST_CHECK_SCORE = 6;
export const MAX_CLUE_LENGTH = 20;

// A card stores its words in clockwise order starting at the top. Rotating the array by one position is therefore the same as a clockwise quarter turn, which is why a turn from the top edge goes to the right edge.
export const EDGE_TOP = 0;
export const EDGE_RIGHT = 1;
export const EDGE_BOTTOM = 2;
export const EDGE_LEFT = 3;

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
  // The player holding each card at this moment, indexed by card index. Null means nobody holds it.
  holders: [
    PlayerId | null,
    PlayerId | null,
    PlayerId | null,
    PlayerId | null,
    PlayerId | null,
  ];
}

export interface PlayerDeal {
  cards: Cards;
  guess: Guess;
}

export type LeafWords = [string, string];
export type Leaves = [LeafWords, LeafWords, LeafWords, LeafWords];

export type CheckAttempt = "first" | "second";

const wordsByLanguage: Record<Language, readonly string[]> = {
  en: englishWords,
  el: greekWords,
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
  const words = shuffle(wordsByLanguage[language]);
  const requiredWordCount = playerCount * CARD_COUNT * WORDS_PER_CARD;

  if (requiredWordCount > words.length) {
    throw new Error(
      `The ${language} word list has ${words.length} words, but ${playerCount} players need ${requiredWordCount}.`,
    );
  }

  const deals: PlayerDeal[] = [];
  for (let playerIndex = 0; playerIndex < playerCount; playerIndex++) {
    const offset = playerIndex * CARD_COUNT * WORDS_PER_CARD;
    const playerWords = words.slice(
      offset,
      offset + CARD_COUNT * WORDS_PER_CARD,
    );
    deals.push({
      cards: createCards(playerWords),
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

// The clue writer reads the answer cards, so this always uses the answer orientation. It returns the two words each leaf faces, in leaf order.
export function leafWords(cards: Cards): Leaves {
  const [topLeft, topRight, bottomLeft, bottomRight] = cards;
  return [
    [topLeft[EDGE_TOP], topRight[EDGE_TOP]],
    [topRight[EDGE_RIGHT], bottomRight[EDGE_RIGHT]],
    [bottomLeft[EDGE_BOTTOM], bottomRight[EDGE_BOTTOM]],
    [topLeft[EDGE_LEFT], bottomLeft[EDGE_LEFT]],
  ];
}

// A phone keyboard can leave a trailing space, and a space alone is not a clue. Trimming on save means a reload and the lock check agree about which leaves are filled.
export function trimClues(clues: Clues): Clues {
  return [clues[0].trim(), clues[1].trim(), clues[2].trim(), clues[3].trim()];
}

export function countFilledClues(clues: Clues): number {
  return trimClues(clues).filter((clue) => clue !== "").length;
}

function createCards(words: readonly string[]): Cards {
  return [
    createCard(words, 0),
    createCard(words, 1),
    createCard(words, 2),
    createCard(words, 3),
    createCard(words, 4),
  ];
}

function createCard(words: readonly string[], cardIndex: CardIndex): Card {
  const offset = cardIndex * WORDS_PER_CARD;
  return [
    words[offset],
    words[offset + 1],
    words[offset + 2],
    words[offset + 3],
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
