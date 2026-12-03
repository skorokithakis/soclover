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
  titleCaseWord,
  triedSlots,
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
  tried: Guess["tried"] = [],
): Guess {
  return { slots, rotations, pool, fixed, tried, holders };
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
  it("fixes the correct slots, records the rest as tried and leaves every card on the board", () => {
    const guess = createGuess(
      [0, 2, 3, 4],
      [0, 90, 180, 270, 0],
      [1],
      [],
      ["p1", "p2", "p3", "p4", "p5"],
    );

    const checked = applyFirstCheck(guess);

    expect(checked.fixed).toEqual([0]);
    expect(checked.tried).toEqual([
      { slot: 1, card: 2, rotation: 180 },
      { slot: 2, card: 3, rotation: 270 },
      { slot: 3, card: 4, rotation: 0 },
    ]);
    expect(checked.slots).toEqual([0, 2, 3, 4]);
    expect(checked.pool).toEqual([1]);
    expect(checked.rotations).toEqual([0, 90, 180, 270, 0]);
    expect(checked.holders).toEqual([null, null, null, null, null]);
  });

  it("leaves no cross on a board where every card is correct", () => {
    const checked = applyFirstCheck(createGuess([0, 1, 2, 3], answerRotations));

    expect(checked.fixed).toEqual([0, 1, 2, 3]);
    expect(checked.tried).toEqual([]);
  });
});

describe("crosses", () => {
  const checkedGuess = createGuess(
    [0, 2, 3, 4],
    [0, 90, 180, 270, 0],
    [1],
    [0],
    [null, null, null, null, null],
    [
      { slot: 1, card: 2, rotation: 180 },
      { slot: 2, card: 3, rotation: 270 },
      { slot: 3, card: 4, rotation: 0 },
    ],
  );

  it("shows a cross on every placement that still matches the first check", () => {
    expect(triedSlots(checkedGuess)).toEqual([1, 2, 3]);
  });

  it("shows the cross again when a card that moved away comes back", () => {
    const away = returnCardToPool(checkedGuess, 2);
    expect(away.slots).toEqual([0, null, 3, 4]);
    expect(triedSlots(away)).toEqual([2, 3]);

    const back = placeCard(away, 2, 1);
    expect(back.slots).toEqual([0, 2, 3, 4]);
    expect(triedSlots(back)).toEqual([1, 2, 3]);
  });

  it("hides the cross when the same card in the slot is turned differently", () => {
    const turned = turnCard(checkedGuess, 2);

    expect(turned.slots).toEqual([0, 2, 3, 4]);
    expect(triedSlots(turned)).toEqual([2, 3]);
  });

  it("shows no cross for the same card in another slot", () => {
    const moved = placeCard(checkedGuess, 2, 3);

    expect(triedSlots(moved)).toEqual([2]);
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

describe("title case", () => {
  it("keeps the tonos on the first letter and turns a final sigma into ς", () => {
    expect(titleCaseWord("ΆΡΗΣ")).toBe("Άρης");
    expect(titleCaseWord("ΚΌΚΟΡΑΣ")).toBe("Κόκορας");
    // Lowercasing the whole word first puts the first letter in its final-sigma context, so the sigma after ω stays ς.
    expect(titleCaseWord("ΏΣ")).toBe("Ώς");
  });
});

describe.each(["en", "el"] as const)("%s deal", (language) => {
  // The deal stores the Greek deck in the title case that the screens show, so the comparison deck follows the same rule.
  const deck = language === "en" ? englishCards : greekCards.map(titleCaseCard);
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

function titleCaseCard(card: Card): Card {
  return [
    titleCaseWord(card[0]),
    titleCaseWord(card[1]),
    titleCaseWord(card[2]),
    titleCaseWord(card[3]),
  ];
}
