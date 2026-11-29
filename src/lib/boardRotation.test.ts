import { describe, expect, it } from "vitest";
import { leafAtTop, normaliseTurn, turnBoardTowardLeaf } from "./boardRotation";

describe("leafAtTop", () => {
  it("names the leaf that the counterclockwise turns bring to the top", () => {
    expect(leafAtTop(0)).toBe(0);
    expect(leafAtTop(-90)).toBe(1);
    expect(leafAtTop(-180)).toBe(2);
    expect(leafAtTop(-270)).toBe(3);
    expect(leafAtTop(-360)).toBe(0);
  });

  it("copes with a board that was turned the other way", () => {
    expect(leafAtTop(90)).toBe(3);
  });
});

describe("turnBoardTowardLeaf", () => {
  it("turns counterclockwise when the tapped leaf is one step away", () => {
    expect(turnBoardTowardLeaf(0, 1)).toBe(-90);
  });

  it("turns clockwise when the tapped leaf is closer that way", () => {
    expect(turnBoardTowardLeaf(0, 3)).toBe(90);
  });

  it("leaves the board alone when the leaf is already at the top", () => {
    expect(turnBoardTowardLeaf(-90, 1)).toBe(-90);
    expect(turnBoardTowardLeaf(270, 1)).toBe(270);
  });

  it("takes the short way around from a turned board", () => {
    expect(turnBoardTowardLeaf(180, 1)).toBe(270);
    expect(turnBoardTowardLeaf(270, 0)).toBe(360);
  });
});

describe("normaliseTurn", () => {
  it("brings a combined card and board rotation back into a quarter turn", () => {
    expect(normaliseTurn(0)).toBe(0);
    expect(normaliseTurn(90)).toBe(90);
    expect(normaliseTurn(-90)).toBe(270);
    expect(normaliseTurn(360)).toBe(0);
    expect(normaliseTurn(450)).toBe(90);
    expect(normaliseTurn(-450)).toBe(270);
  });
});
