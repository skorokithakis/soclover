// The URL comes from the environment because one PocketBase instance is shared by several apps, and the local and production hosts differ. There is deliberately no fallback: a missing value must stop the app instead of sending requests to an instance that happens to answer.
const rawPocketBaseUrl = import.meta.env.VITE_POCKETBASE_URL;

if (!rawPocketBaseUrl) {
  throw new Error(
    "VITE_POCKETBASE_URL is not set. Set it in the environment that builds or serves the app.",
  );
}

export const pocketBaseUrl: string = rawPocketBaseUrl;
