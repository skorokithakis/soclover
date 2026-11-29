// The same build is served at the root of soclover.stavros.io and at games.stavros.io/soclover/, so the invite link must keep whatever directory the app was loaded from instead of assuming the origin root. Resolving "./" against the current page URL keeps that directory and drops any existing query or fragment.
export function buildInviteLink(code: string): string {
  const url = new URL("./", window.location.href);
  url.hash = code;
  return url.toString();
}
