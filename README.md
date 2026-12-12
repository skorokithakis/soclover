# So Clover

A web version of the cooperative word game So Clover, for 2 to 16 players. Each player uses their own phone.

The frontend is a static Svelte app on GitHub Pages. The backend is a PocketBase instance. The repository holds the collection schema and its access rules, in `pocketbase/collections.json`, and one PocketBase hook, in `pocketbase/pb_hooks/soclover_cleanup.pb.js`, which deletes old rooms.

## How access works

There are no accounts. A room has two keys:

- The room code has 5 letters. Players use it only to find the room. One route accepts it, and the rate limiter protects that route.
- The room id is the 15-character record id that PocketBase gives the game. The lookup returns it, the browser keeps it, and every other request needs it.

Players in a room trust each other. Any player in a room can read and change everything in that room, and that includes the answers.

## Local development

You need Node 24, pnpm 11 and the PocketBase v0.40 binary.

1. Download PocketBase for your platform and put the binary at `pocketbase/pocketbase`. Git ignores it.
2. Create a superuser and start the server:

   ```sh
   cd pocketbase
   ./pocketbase superuser upsert you@example.com a-long-password
   ./pocketbase serve --http 127.0.0.1:8091
   ```

   PocketBase loads hooks from `pb_hooks` next to its data directory, so this command also loads the cleanup hook.

3. Open `http://127.0.0.1:8091/_/`, go to Settings > Import collections and load `pocketbase/collections.json`. Turn on "Merge with the existing collections" before you confirm, as on the shared instance.
4. Start the app:

   ```sh
   pnpm install
   VITE_POCKETBASE_URL=http://127.0.0.1:8091 pnpm dev
   ```

The other commands are `pnpm check` (types), `pnpm test`, `pnpm build` and `pnpm format`.

## Backend setup on a shared instance

The collections are named `soclover_games` and `soclover_players`. The schema does not use or change the `users` collection.

### Import the schema

**Warning: the default setting of the import screen deletes the collections of other apps.** In PocketBase v0.40 the switch "Merge with the existing collections" is off by default. With the switch off, PocketBase deletes every collection that is not in the file, with all its records.

Deploy the frontend before you import this schema. An older page sends no expected phase and index, so the update rule rejects every phase change until that page reloads. It sends no expected guess state either, so the rule rejects its card moves, holds, turns and checks until it reloads. A rejected check saves nothing, so the room keeps the board and score it already had.

1. Make a backup first, in Settings > Backups.
2. Go to Settings > Import collections and load `pocketbase/collections.json`.
3. Turn on "Merge with the existing collections". The switch shows only after you load the file.
4. Press Review. The review must show only `soclover_games` and `soclover_players`, as added or changed. If it shows a deleted collection or a change to a collection of another app, stop and close the review.
5. Confirm.

The file gives each collection and field a fixed id. A later import updates the same collections and does not create duplicates. Import the file again, with the same steps, after each schema change.

### Deploy the cleanup hook

Copy `pocketbase/pb_hooks/soclover_cleanup.pb.js` into the `pb_hooks` directory of the instance. With the default `--hooksWatch` setting, PocketBase watches that directory and restarts itself when the file changes, so the hook loads without a manual restart. The restart briefly interrupts every app on the instance. If the `pb_hooks` directory did not exist when PocketBase started, or hook watching is off, restart PocketBase by hand.

The hook registers the cron job `soclover_cleanup`, which runs every hour. The file name and the job id keep the `soclover_` prefix because the instance is shared.

### Turn on the rate limiter

In Settings > Application, enable rate limiting and add one rule:

- Label: `soclover_games:list`
- Max requests: 20
- Duration: 60 seconds

This rule limits the only route that accepts the short room code. Without it, a script can try every code. Each new player uses one request, and phones on the same Wi-Fi usually share one address. A limit of 20 lets a full room of 16 players join within one minute from one network.

The limiter applies to the whole instance. PocketBase suggests default rules, such as `*:create` and `/api/`. They apply to every app on the instance, so check them before you save.

### Set the trusted proxy header

In Settings > Application, set the header that your reverse proxy uses for the client address (for example `X-Forwarded-For`).

Without this setting, every visitor has the address of the proxy. The limiter then counts all visitors as one, and one person can block every join.

### Other requirements

- PocketBase allows requests from all origins by default. If you start it with the `--origins` flag, add `https://soclover.stavros.io`.
- The reverse proxy must not buffer Server-Sent Events. Live updates use one long-lived response from `/api/realtime`.
- Rooms are deleted automatically. Every hour, the `soclover_cleanup` hook deletes each game whose `updated` time is more than two days old. That time changes only when the game record changes (start, next clover, results, play again), not when players move cards or write clues. The cascade delete removes the players of the room, and their phones return to the Join screen.

## Deployment

Each push to `master` runs `.github/workflows/deploy.yml`. It runs the type check and the tests, builds the app and publishes it to GitHub Pages.

The build is path-agnostic: it uses relative URLs throughout, so the same `dist` can be served from the root of a domain or from any subpath (for example `games.stavros.io/soclover/`) without rebuilding.

The repository needs these settings:

- Pages source: GitHub Actions.
- Pages custom domain: `soclover.stavros.io`. The file `public/CNAME` holds the same name.
- Actions variable `VITE_POCKETBASE_URL`: the public URL of the PocketBase instance. The workflow stops when this variable is empty or is not an `https://` URL.

## Design

`misc/design_reference.html` is the visual reference for all screens.
