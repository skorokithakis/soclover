// Removes rooms that have not changed for two days. This instance is shared with other apps, so the job id carries the soclover_ prefix.
cronAdd("soclover_cleanup", "@hourly", () => {
  // A bound parameter keeps the date out of the filter string. PocketBase parses its own datetime format, which is the ISO string with a space instead of the T.
  const cutoff = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
    .toISOString()
    .replace("T", " ");
  const games = $app.findRecordsByFilter(
    "soclover_games",
    "updated < {:cutoff}",
    "",
    0,
    0,
    { cutoff },
  );
  // The game relation on soclover_players has cascadeDelete, so deleting a game removes its players too.
  for (const game of games) {
    $app.delete(game);
  }
});
