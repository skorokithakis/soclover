<script lang="ts">
  import { openHowToPlay } from "../howToPlay.svelte";
  import IconButton from "./IconButton.svelte";
</script>

<IconButton label="How to play" onclick={openHowToPlay}>
  <span class="help-glyph" aria-hidden="true">?</span>
</IconButton>

<style>
  .help-glyph {
    font-family: var(--font-display);
    font-size: 17px;
    font-weight: 800;
    line-height: 1;
  }
</style>
