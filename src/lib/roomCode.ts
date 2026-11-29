// The fragment is a room code only when it is exactly five ASCII letters in any case. Anything else is not a code, so the app restores the stored room rather than pre-filling a partial or foreign value.
export function parseRoomCode(fragment: string): string | null {
  const value = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  return /^[A-Za-z]{5}$/.test(value) ? value.toUpperCase() : null;
}
