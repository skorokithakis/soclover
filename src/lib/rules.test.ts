import { describe, expect, it } from "vitest";
import {
  check,
  deal,
  rotateCardClockwise,
  scoreCheck,
  type Guess,
  type Rotation,
} from "./rules";

function createGuess(
  slots: Guess["slots"],
  rotations: Guess["rotations"],
): Guess {
  return {
    slots,
    rotations,
    pool: [],
    fixed: [],
    holders: [null, null, null, null, null],
  };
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
