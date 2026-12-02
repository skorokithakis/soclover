import { describe, expect, it } from "vitest";
import {
  CARD_COUNT,
  applyFirstCheck,
  check,
  deal,
  isValidClue,
  placeCard,
  returnCardToPool,
  rotateCardClockwise,
  scoreCheck,
  turnCard,
  type Card,
  type Guess,
  type Rotation,
} from "./rules";
import { greekCards } from "./words/el";
import { englishCards } from "./words/en";

function createGuess(
  slots: Guess["slots"],
  rotations: Guess["rotations"],
  pool: Guess["pool"] = [],
  fixed: Guess["fixed"] = [],
  holders: Guess["holders"] = [null, null, null, null, null],
  wrong: Guess["wrong"] = [],
): Guess {
  return { slots, rotations, pool, fixed, wrong, holders };
}

const answerRotations: Guess["rotations"] = [0, 0, 0, 0, 0];

describe("rotation", () => {
  it("turns a card clockwise through four quarter turns", () => {
    const rotation: Rotation = 0;
    expect(rotateCardClockwise(rotation)).toBe(90);
    expect(rotateCardClockwise(90)).toBe(180);
    expect(rotateCardClockwise(180)).toBe(270);
    expect(rotateCardClockwise(270)).toBe(0);
  });
});

describe("placing cards", () => {
  it("moves a pool card into an empty slot and clears its holder", () => {
    const guess = createGuess(
      [null, null, null, null],
      [0, 0, 0, 0, 0],
      [0, 1, 2, 3, 4],
      [],
      ["p1", null, null, null, null],
    );

    const placed = placeCard(guess, 0, 2);

    expect(placed.slots).toEqual([null, null, 0, null]);
    expect(placed.pool).toEqual([1, 2, 3, 4]);
    expect(placed.holders[0]).toBeNull();
  });

  it("sends the card of a full slot back to the pool when a pool card takes it", () => {
    const guess = createGuess(
      [1, null, null, null],
      [0, 0, 0, 0, 0],
      [0, 2, 3, 4],
    );

    const placed = placeCard(guess, 0, 0);

    expect(placed.slots).toEqual([0, null, null, null]);
    expect(placed.pool).toEqual([2, 3, 4, 1]);
  });

  it("swaps two cards between slots", () => {
    const guess = createGuess([0, 1, null, null], [0, 0, 0, 0, 0], [2, 3, 4]);

    const placed = placeCard(guess, 0, 1);

    expect(placed.slots).toEqual([1, 0, null, null]);
    expect(placed.pool).toEqual([2, 3, 4]);
  });

  it("returns a slot card to the pool", () => {
    const guess = createGuess(
      [0, null, null, null],
      [0, 90, 0, 0, 0],
      [1, 2, 3, 4],
      [],
      [null, null, null, null, null],
    );

    const returned = returnCardToPool(guess, 0);

    expect(returned.slots).toEqual([null, null, null, null]);
    expect(returned.pool).toEqual([1, 2, 3, 4, 0]);
    expect(returned.rotations[0]).toBe(0);
  });

  it("does not move a card into or out of a fixed slot", () => {
    const guess = createGuess(
      [0, null, null, null],
      [0, 0, 0, 0, 0],
      [1, 2, 3, 4],
      [0],
    );

    expect(placeCard(guess, 1, 0)).toBe(guess);
    expect(returnCardToPool(guess, 0)).toBe(guess);
    expect(turnCard(guess, 0)).toBe(guess);
  });
});

describe("turning and holding cards", () => {
  it("turns a card clockwise and clears its holder", () => {
    const guess = createGuess(
      [null, null, null, null],
      [0, 0, 0, 0, 0],
      [0, 1, 2, 3, 4],
      [],
      [null, "p1", null, null, null],
    );

    const turned = turnCard(guess, 1);

    expect(turned.rotations[1]).toBe(90);
    expect(turned.holders[1]).toBeNull();
  });
});

describe("first check", () => {
  it("fixes the correct slots, marks the rest wrong and leaves every card on the board", () => {
    const guess = createGuess(
      [0, 2, 3, 4],
      [0, 90, 180, 270, 0],
      [1],
      [],
      ["p1", "p2", "p3", "p4", "p5"],
    );

    const checked = applyFirstCheck(guess);

    expect(checked.fixed).toEqual([0]);
    expect(checked.wrong).toEqual([1, 2, 3]);
    expect(checked.slots).toEqual([0, 2, 3, 4]);
    expect(checked.pool).toEqual([1]);
    expect(checked.rotations).toEqual([0, 90, 180, 270, 0]);
    expect(checked.holders).toEqual([null, null, null, null, null]);
  });

  it("leaves no cross on a board where every card is correct", () => {
    const checked = applyFirstCheck(createGuess([0, 1, 2, 3], answerRotations));

    expect(checked.fixed).toEqual([0, 1, 2, 3]);
    expect(checked.wrong).toEqual([]);
  });
});

describe("clearing crosses", () => {
  it("clears the cross when a wrong card leaves its slot", () => {
    const guess = createGuess(
      [0, 2, 3, null],
      [0, 0, 0, 0, 0],
      [1, 4],
      [0],
      [null, null, null, null, null],
      [1, 2],
    );

    const placed = placeCard(guess, 2, 3);

    expect(placed.slots).toEqual([0, null, 3, 2]);
    expect(placed.wrong).toEqual([2]);
  });

  it("clears the cross when a card is dropped into a wrong slot", () => {
    const guess = createGuess(
      [0, null, 3, null],
      [0, 0, 0, 0, 0],
      [1, 2, 4],
      [0],
      [null, null, null, null, null],
      [2],
    );

    const placed = placeCard(guess, 1, 2);

    expect(placed.slots).toEqual([0, null, 1, null]);
    expect(placed.wrong).toEqual([]);
  });

  it("clears both crosses of a swap between two wrong slots", () => {
    const guess = createGuess(
      [0, 2, 3, null],
      [0, 0, 0, 0, 0],
      [1, 4],
      [0],
      [null, null, null, null, null],
      [1, 2],
    );

    const placed = placeCard(guess, 3, 1);

    expect(placed.slots).toEqual([0, 3, 2, null]);
    expect(placed.wrong).toEqual([]);
  });

  it("clears the cross when a wrong card goes back to the pool, but not when the pool card does", () => {
    const guess = createGuess(
      [0, 2, 3, null],
      [0, 0, 0, 0, 0],
      [1, 4],
      [0],
      ["p1", "p2", "p3", "p4", "p5"],
      [1, 2],
    );

    expect(returnCardToPool(guess, 3).wrong).toEqual([1]);
    // Card 1 is already out, so the drop moves nothing and the crosses stay.
    expect(returnCardToPool(guess, 1).wrong).toEqual([1, 2]);
  });

  it("clears the cross when the card in a wrong slot turns, but not when a pool card does", () => {
    const guess = createGuess(
      [0, 2, 3, null],
      [0, 0, 0, 0, 0],
      [1, 4],
      [0],
      [null, null, null, null, null],
      [1, 2],
    );

    expect(turnCard(guess, 2).wrong).toEqual([2]);
    expect(turnCard(guess, 1).wrong).toEqual([1, 2]);
  });

  it("keeps the crosses that the action does not touch", () => {
    const guess = createGuess(
      [0, 2, 3, null],
      [0, 0, 0, 0, 0],
      [1, 4],
      [0],
      [null, null, null, null, null],
      [1, 2],
    );

    expect(placeCard(guess, 1, 3).wrong).toEqual([1, 2]);
  });
});

describe("check", () => {
  it("accepts only the answer card in its own slot at rotation zero", () => {
    expect(check(createGuess([0, 1, 2, 3], answerRotations))).toEqual([
      0, 1, 2, 3,
    ]);
    expect(check(createGuess([0, 1, 2, 3], [0, 90, 0, 0, 0]))).toEqual([
      0, 2, 3,
    ]);
    expect(check(createGuess([1, 0, 2, 3], answerRotations))).toEqual([2, 3]);
    expect(
      check(createGuess([null, null, null, null], answerRotations)),
    ).toEqual([]);
  });
});

describe("scoring", () => {
  it("scores six only for a fully correct first check", () => {
    expect(
      scoreCheck(createGuess([0, 1, 2, 3], answerRotations), "first"),
    ).toBe(6);
    expect(
      scoreCheck(createGuess([0, 1, 2, 3], [0, 90, 0, 180, 0]), "first"),
    ).toBe(0);
  });

  it("scores one point per correct card on the second check", () => {
    expect(
      scoreCheck(createGuess([0, 1, 2, 3], answerRotations), "second"),
    ).toBe(4);
    expect(
      scoreCheck(createGuess([0, 1, 2, 3], [0, 90, 0, 0, 0]), "second"),
    ).toBe(3);
    expect(
      scoreCheck(
        createGuess([null, null, null, null], answerRotations),
        "second",
      ),
    ).toBe(0);
  });
});

describe("clue validation", () => {
  it("allows one word, a trailing space and a hyphen, but not an inner space", () => {
    // A phone keyboard can leave a trailing space, which trimClues removes on save, so it must not block the lock.
    expect(isValidClue("icecream ")).toBe(true);
    // A hyphen joins a compound word, which the rules allow as a single clue.
    expect(isValidClue("ice-cream")).toBe(true);
    expect(isValidClue("ice cream")).toBe(false);
  });
});

describe.each(["en", "el"] as const)("%s deal", (language) => {
  const deck = language === "en" ? englishCards : greekCards;
  const maximumPlayerCount = Math.floor(deck.length / CARD_COUNT);

  it("deals whole cards, each a cyclic turn of one deck card", () => {
    const cards = deal(language, 6).flatMap(({ cards }) => cards);

    for (const card of cards) {
      expect(deck.some((deckCard) => isCyclicTurn(card, deckCard))).toBe(true);
    }
  });

  it("deals each deck card at most once", () => {
    const dealt = deal(language, 6).flatMap(({ cards }) => cards);
    const indices = dealt.map((card) =>
      deck.findIndex((deckCard) => isCyclicTurn(card, deckCard)),
    );

    expect(new Set(indices).size).toBe(indices.length);
  });

  it("deals as many cards as the deck can fill and throws when it runs out", () => {
    const cards = deal(language, maximumPlayerCount).flatMap(
      (playerDeal) => playerDeal.cards,
    );
    expect(cards).toHaveLength(maximumPlayerCount * CARD_COUNT);

    expect(() => deal(language, maximumPlayerCount + 1)).toThrow(
      `The ${language} deck has ${deck.length} cards, but ${maximumPlayerCount + 1} players need ${(maximumPlayerCount + 1) * CARD_COUNT}.`,
    );
  });
});

// The four words keep their order around the card, so only a cyclic turn of the deck card is allowed.
function isCyclicTurn(card: Card, deckCard: Card): boolean {
  return [0, 1, 2, 3].some((offset) =>
    card.every((word, index) => word === deckCard[(index + offset) % 4]),
  );
}
