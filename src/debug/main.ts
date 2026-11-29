import { mount } from "svelte";
import Debug from "./Debug.svelte";

const target = document.getElementById("debug");

if (target === null) {
  throw new Error('debug.html has no element with the id "debug".');
}

mount(Debug, { target });
