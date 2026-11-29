import { describe, expect, it } from "vitest";
import { parseRoomCode } from "./roomCode";

describe("parseRoomCode", () => {
  it("accepts exactly five ASCII letters in any case", () => {
    expect(parseRoomCode("ABCDE")).toBe("ABCDE");
    expect(parseRoomCode("#ABCDE")).toBe("ABCDE");
    expect(parseRoomCode("abcde")).toBe("ABCDE");
  });

  it("rejects every other fragment", () => {
    expect(parseRoomCode("ABCD")).toBeNull();
    expect(parseRoomCode("ABCDEF")).toBeNull();
    expect(parseRoomCode("ABC-DE")).toBeNull();
    expect(parseRoomCode("")).toBeNull();
    expect(parseRoomCode("#")).toBeNull();
    expect(parseRoomCode("ΑΒΓΔΕ")).toBeNull();
  });
});
