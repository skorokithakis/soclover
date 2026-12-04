import { room } from "./room.svelte";

// The "?" buttons on the top bar and on the join screen, and the one sheet in App that they open, share this state. It lives in memory only: the owner chose no first-run auto-open, and after a reload the player is back on a screen with its own "?" button.

let open = $state(false);

export const howToPlay = {
  get open(): boolean {
    return open;
  },
  // The sheet marks the step of the screen it shows on. A player who is not in the round waits during the clues phase, which is still step 1, and the join screen and the lobby come before the first step.
  get step(): number | null {
    if (room.game === null || room.game.phase === "lobby") {
      return null;
    }
    if (room.game.phase === "clues") {
      return 1;
    }
    if (room.game.phase === "guess") {
      return 2;
    }
    return 3;
  },
};

export function openHowToPlay(): void {
  open = true;
}

export function closeHowToPlay(): void {
  open = false;
}
