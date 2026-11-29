// The order is part of the identity: inserting a colour anywhere but the end recolours existing players.
export const playerColours = [
  "var(--colour-player-coral)",
  "var(--colour-player-yellow)",
  "var(--colour-player-blue)",
  "var(--colour-player-lilac)",
  "var(--colour-player-green)",
  "var(--colour-player-pink)",
  "var(--colour-player-orange)",
  "var(--colour-player-teal)",
  "var(--colour-player-magenta)",
  "var(--colour-player-lime)",
  "var(--colour-player-sand)",
  "var(--colour-player-periwinkle)",
  "var(--colour-player-grey)",
  "var(--colour-player-terracotta)",
  "var(--colour-player-sky)",
  "var(--colour-player-red)",
] as const;

export function colourForPlayerIndex(colourIndex: number): string {
  return playerColours[colourIndex % playerColours.length];
}
