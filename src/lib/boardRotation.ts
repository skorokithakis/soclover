import { ROTATIONS, type Rotation } from "./rules";

// The board turns counterclockwise, so the leaves reach the top in the order top, right, bottom, left.
export function leafAtTop(boardRotation: number): number {
  return (((-boardRotation / 90) % 4) + 4) % 4;
}

// Tapping a leaf turns the board the short way. Tapping the leaf already at the top does nothing, and a leaf one step away moves one step instead of three.
export function turnBoardTowardLeaf(
  boardRotation: number,
  leafIndex: number,
): number {
  const targetRotation = -90 * leafIndex;
  const difference = (((targetRotation - boardRotation) % 360) + 360) % 360;
  return boardRotation + (difference > 180 ? difference - 360 : difference);
}

// WordCard only accepts the four upright quarter turns, so a card's own rotation and the board's rotation must come back into that range.
export function normaliseTurn(degrees: number): Rotation {
  const steps = Math.round(degrees / 90);
  return ROTATIONS[((steps % 4) + 4) % 4];
}
