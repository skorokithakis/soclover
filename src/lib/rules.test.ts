import { describe, expect, it } from "vitest";
import {
  applyFirstCheck,
  check,
  deal,
  placeCard,
  returnCardToPool,
  rotateCardClockwise,
  scoreCheck,
  setCardHolder,
  turnCard,
  type Guess,
  type Rotation,
} from "./rules";

function createGuess(
  slots: Guess["slots"],
  rotations: Guess["rotations"],
  pool: Guess["pool"] = [],
  fixed: Guess["fixed"] = [],
  holders: Guess["holders"] = [null, null, null, null, null],
): Guess {
  return { slots, rotations, pool, fixed, holders };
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

  it("sets and clears a holder", () => {
    const guess = createGuess([null, null, null, null], answerRotations);

    const held = setCardHolder(guess, 4, "p1");
    expect(held.holders[4]).toBe("p1");

    const released = setCardHolder(held, 4, null);
    expect(released.holders[4]).toBeNull();
  });
});

describe("first check", () => {
  it("fixes the correct slots and returns the other cards to the pool", () => {
    const guess = createGuess(
      [0, 2, 3, 4],
      [0, 90, 180, 270, 0],
      [1],
      [],
      ["p1", "p2", "p3", "p4", "p5"],
    );

    const checked = applyFirstCheck(guess);

    expect(checked.fixed).toEqual([0]);
    expect(checked.slots).toEqual([0, null, null, null]);
    expect(checked.pool).toEqual([1, 2, 3, 4]);
    expect(checked.rotations).toEqual([0, 90, 180, 270, 0]);
    expect(checked.holders).toEqual([null, null, null, null, null]);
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

describe.each(["en", "el"] as const)("%s deal", (language) => {
  it("uses every word at most once across the whole game", () => {
    const deals = deal(language, 6);
    const words = deals.flatMap(({ cards }) => cards.flatMap((card) => card));
    expect(words).toHaveLength(6 * 5 * 4);
    expect(new Set(words).size).toBe(words.length);
  });
});
