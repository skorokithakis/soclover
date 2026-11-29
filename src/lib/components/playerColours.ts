// The order is part of the identity: inserting a colour anywhere but the end recolours existing players.
export const playerColours = [
  "var(--colour-player-coral)",
  "var(--colour-player-yellow)",
  "var(--colour-player-blue)",
  "var(--colour-player-lilac)",
  "var(--colour-player-green)",
  "var(--colour-player-pink)",
] as const;

export function colourForPlayerIndex(colourIndex: number): string {
  return playerColours[colourIndex % playerColours.length];
}
