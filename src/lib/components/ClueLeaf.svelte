<script lang="ts">
  import type { Snippet } from "svelte";

  type LeafEdge = "top" | "right" | "bottom" | "left";
  type ClueLeafState = "text" | "active" | "empty";

  interface Props {
    edge: LeafEdge;
    state?: ClueLeafState;
    text?: string;
    /** Turns the board so that this leaf comes to the top; leaves that cannot be tapped omit it. */
    onclick?: () => void;
    children?: Snippet;
  }

  let { edge, state = "text", text, onclick, children }: Props = $props();

  const edgeTurns: Record<LeafEdge, number> = {
    top: 0,
    right: 90,
    bottom: 180,
    left: 270,
  };

  const turn = $derived(edgeTurns[edge]);
  const isSide = $derived(edge === "left" || edge === "right");

  // The board scales with the viewport, and a 20-character clue in either script can be wider than the leaf. Measuring the real text keeps the reduction to the cases that need it instead of shrinking every clue.
  function fitContent(
    node: HTMLDivElement,
    measurementKey: string,
  ): { update: (nextKey: string) => void; destroy: () => void } {
    const MINIMUM_FONT_SIZE = 9;
    let currentKey = measurementKey;

    function contentWidth(): number {
      const child = node.firstElementChild;
      if (child instanceof HTMLInputElement) {
        return child.scrollWidth;
      }
      if (child instanceof HTMLElement) {
        // A side leaf turns its content, so a bounding width would describe the rotated box's width rather than how long the text is.
        return child.offsetWidth;
      }
      return 0;
    }

    function fit(): void {
      const available = node.clientWidth;
      if (available === 0) {
        return;
      }

      node.style.fontSize = "";
      let fontSize = Number.parseFloat(getComputedStyle(node).fontSize);
      while (fontSize > MINIMUM_FONT_SIZE && contentWidth() > available) {
        fontSize -= 0.5;
        node.style.fontSize = `${fontSize}px`;
      }
    }

    fit();

    // The content width comes from the viewport, so a window resize is the only layout change that needs a new measurement. Observing the content itself would also fire on the height change from the new font size.
    const handleWindowResize = (): void => fit();
    window.addEventListener("resize", handleWindowResize);

    // A clue saved in Greek uses a font that may finish loading after this measurement, and a font swap changes the width without resizing the content box. Re-fitting when the loaded set changes keeps a reloaded long clue inside its leaf.
    const handleFontsLoaded = (): void => fit();
    document.fonts.addEventListener("loadingdone", handleFontsLoaded);

    return {
      update(nextKey: string): void {
        if (nextKey === currentKey) {
          return;
        }
        currentKey = nextKey;
        fit();
      },
      destroy(): void {
        window.removeEventListener("resize", handleWindowResize);
        document.fonts.removeEventListener("loadingdone", handleFontsLoaded);
      },
    };
  }
</script>

<svelte:element
  this={onclick === undefined ? "div" : "button"}
  type={onclick === undefined ? undefined : "button"}
  class="leaf"
  class:active={state === "active"}
  class:empty={state === "empty"}
  class:side={isSide}
  role={onclick === undefined ? undefined : "button"}
  {onclick}
>
  <div
    class="content"
    style:transform={`rotate(${turn}deg)`}
    use:fitContent={`${state}:${text ?? ""}`}
  >
    {#if state === "empty"}
      <span class="placeholder">{text}</span>
    {:else if children}
      {@render children()}
    {:else}
      <span class="text">{text}</span>
    {/if}
  </div>
</svelte:element>

<style>
  .leaf {
    width: 100%;
    height: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
    min-width: 0;
    min-height: 0;
    padding: 0;
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: calc(var(--board-size, 360px) * 12 / 360);
    color: inherit;
    font: inherit;
  }

  /* Only the leaves that turn the board are buttons, so they need the pointer and the keyboard focus ring without the browser's button chrome. */
  button.leaf {
    appearance: none;
    cursor: pointer;
  }

  .leaf:focus-visible {
    outline: 3px solid var(--colour-ink);
    outline-offset: 2px;
  }

  .leaf.active {
    background: var(--colour-yellow);
    border-width: 3px;
  }

  .leaf.empty {
    background: transparent;
    border-color: var(--colour-disabled-border);
    border-style: dashed;
  }

  .content {
    width: 100%;
    /* A side leaf's content is wider than its 44px cell, and a flex item would otherwise shrink it to the cell and defeat the fit measurement. */
    flex: none;
    display: flex;
    justify-content: center;
    align-items: center;
    color: var(--colour-ink);
    font-family: var(--font-hand);
    font-size: calc(var(--board-size, 360px) * 25 / 360);
    line-height: 1;
    white-space: nowrap;
  }

  /* A side leaf is 44px wide and 244px tall, so its unrotated content needs the long dimension as its width. */
  .leaf.side .content {
    width: calc(var(--board-size, 360px) * 240 / 360);
  }

  .placeholder {
    color: var(--colour-ink-secondary);
    font-family: var(--font-body);
    font-size: calc(var(--board-size, 360px) * 13 / 360);
    font-weight: 600;
  }

  .content :global(input) {
    width: 100%;
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: center;
  }

  /* The yellow leaf is the only text field on the clue screen, so its fill and the caret already show where typing goes. A ring inside the leaf's own border looked like a second, cramped border. */
  .content :global(input:focus-visible) {
    outline: none;
  }
</style>
