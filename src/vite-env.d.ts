/// <reference types="vite/client" />

interface ImportMetaEnv {
  // There is no default; src/lib/config.ts stops the app when this is missing.
  readonly VITE_POCKETBASE_URL?: string;
}
