import { mount } from "svelte";
import "./app.css";
// Imported for the check alone: the config module throws during startup when VITE_POCKETBASE_URL is missing, long before the first request would fail.
import "./lib/config";
// Imported here so the install event is caught while the app starts, before the Join screen mounts.
import "./lib/install.svelte";
import App from "./App.svelte";

const target = document.getElementById("app");

if (target === null) {
  throw new Error('index.html has no element with the id "app".');
}

const app = mount(App, { target });

export default app;
