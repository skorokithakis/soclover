<script module lang="ts">
  export type CardEdge = "top" | "right" | "bottom" | "left";

  export interface CardWords {
    top: string;
    right: string;
    bottom: string;
    left: string;
  }

  // A word is as wide in ems on every card, so each distinct word is measured once per page, whoever shows it. The same card can be in the pool and under the pointer at once, and the board can show a card that the recap shows later.
  const wordWidths = new Map<string, number>();
</script>

<script lang="ts">
  import CloverMark from "./CloverMark.svelte";
  import { colourForPlayerIndex } from "./playerColours";

  type CardTurn = 0 | 90 | 180 | 270;

  interface BaseProps {
    words: CardWords;
    /** Degrees of decorative tilt, independent of the quarter turn. */
    tilt?: number;
    /** The clockwise quarter turn of the whole card, including its words. */
    turn?: CardTurn;
    /** Explicit size in pixels or as a CSS length; otherwise the card takes its container's size. */
    size?: number | string;
    /** The edges that face away from the clover and carry the words being clued. */
    outerEdges?: readonly CardEdge[];
    showTick?: boolean;
    showCross?: boolean;
    /** The screen's rotation around the card, so the hard shadow can stay at the screen's bottom right and the tick or cross can stay upright. */
    shadowRotation?: number;
    /** Turns the card into a drag source. Leaving it out keeps the card read only. */
    onpointerdown?: (event: PointerEvent) => void;
    dragging?: boolean;
  }

  // A tag always needs its holder's colour index, so the two cannot be supplied separately by mistake.
  type Props = BaseProps &
    (
      | { nameTag: string; holderColourIndex: number }
      | { nameTag?: undefined; holderColourIndex?: undefined }
    );

  let {
    words,
    tilt = 0,
    turn = 0,
    size,
    outerEdges = ["top", "right", "bottom", "left"],
    nameTag,
    holderColourIndex,
    showTick = false,
    showCross = false,
    shadowRotation = 0,
    onpointerdown,
    dragging = false,
  }: Props = $props();

  // The edge order follows a clockwise walk around the card so each word reads outwards.
  const edges = [
    { name: "top", rotation: 0 },
    { name: "right", rotation: 90 },
    { name: "bottom", rotation: 180 },
    { name: "left", rotation: 270 },
  ] as const satisfies ReadonlyArray<{ name: CardEdge; rotation: number }>;

  const cardSize = $derived(
    size === undefined
      ? undefined
      : typeof size === "number"
        ? `${size}px`
        : size,
  );
  // 108px and 118px cards both use the base word size; smaller explicit cards scale down from there. A desktop board raises the cap with the board, so a pool card and the card that follows the pointer keep the words of the picked card.
  const cardFontSize = $derived(
    size === undefined
      ? undefined
      : `min(var(--word-font-cap, 14px), calc(var(--word-card-size, 118px) * 14 / 108))`,
  );
  const tagColour = $derived(
    holderColourIndex === undefined
      ? undefined
      : colourForPlayerIndex(holderColourIndex),
  );
  const interactive = $derived(onpointerdown !== undefined);

  let card: HTMLElement;
  let turningFace: HTMLElement;
  let measurer: HTMLSpanElement;
  // One scale per entry of edges, applied as a ratio of the card's word size.
  let wordScales = $state([1, 1, 1, 1]);

  // A word can only meet the words on the two edges beside it in a corner, and it reaches into that corner only as deep as its padding and line height. So when no word is wider than the card minus that depth on both sides, no two words can ever meet, however long they are. A word that fits keeps the base size. A wider one shrinks by the ratio of the two widths.
  //
  // Both widths are divided by the word size first, so the ratio is the same at every card size and on a board that grows with the window. One measurement per word is then enough for the whole page, with nothing watching the card for size changes.
  //
  // The waiting happens here rather than inside fitWords, so the card's elements are only read while the card is still the one that asked. A card that leaves the screen while a font is loading would otherwise be measured after its bound elements were cleared.
  $effect(() => {
    const cardWords = edges.map((edge) => words[edge.name]);
    let cancelled = false;
    loadWordFonts(cardWords).then(() => {
      if (!cancelled) {
        wordScales = fitWords(cardWords);
      }
    });
    return () => {
      cancelled = true;
    };
  });

  // Waiting for the document's fonts is not enough: that promise has already resolved once the join screen's Latin font is loaded, and a Greek card mounted afterwards would be measured in the fallback font. So the display font is loaded explicitly for each word. Chromium loads every family of the list that matches the weight and style, whatever letters the word has, so an English card downloads the Greek font as well; it is 7.6 KB. A word measured before is skipped, because every width in the cache was measured after its own font had loaded.
  function loadWordFonts(cardWords: string[]): Promise<void> {
    // The shorthand is built from the measurer's own computed style, so the browser loads exactly the families, weight and size the words are shown in.
    const text = getComputedStyle(measurer);
    const font = `${text.fontStyle} ${text.fontWeight} ${text.fontSize} ${text.fontFamily}`;
    return Promise.all(
      cardWords
        .filter((word) => !wordWidths.has(word))
        .map((word) => document.fonts.load(font, word)),
    ).then(() => undefined);
  }

  function fitWords(cardWords: string[]): number[] {
    const textSize = getComputedStyle(measurer);
    const fontSize = Number.parseFloat(textSize.fontSize);
    const cornerDepth =
      Number.parseFloat(textSize.paddingTop) +
      Number.parseFloat(textSize.lineHeight);
    // The words start at the inner edge of the turning face's border, not at the outer edge of the card, so the width they can use is the width inside that border.
    const cardWidth = Number.parseFloat(getComputedStyle(card).width);
    const borderWidth = Number.parseFloat(
      getComputedStyle(turningFace).borderLeftWidth,
    );
    const safeWidthInEms =
      (cardWidth - 2 * borderWidth - 2 * cornerDepth) / fontSize;

    return cardWords.map((word) => {
      let widthInEms = wordWidths.get(word);
      if (widthInEms === undefined) {
        measurer.textContent = word;
        widthInEms =
          Number.parseFloat(getComputedStyle(measurer).width) / fontSize;
        wordWidths.set(word, widthInEms);
      }
      return Math.min(1, safeWidthInEms / widthInEms);
    });
  }

  // The shadow is a drop-shadow on a wrapper in the tilted face's coordinates: it follows the card's outline as the card turns, while its offset stays in the face's frame. A box-shadow on the turning card would swing its offset around with the quarter turn, and a shadow on the untilted outer element stayed square and showed as a detached dark edge behind a tilted card. Multiplying the 3px offset by the inverse of the screen rotation plus the tilt keeps it pointing down and right after the board turns or the card tilts.
  //
  // The angle also goes to CSS as a registered <angle>, so the offset can be computed with cos()/sin() and transitioned in step with the board's 250ms turn. The numbers below stay as a fallback for browsers that cannot parse the trig functions, and keep the old jumping shadow there instead of no shadow at all. The angle accumulates rather than wrapping to 0-359deg, so the transition never takes the long way round.
  const shadowRadians = $derived(((shadowRotation + tilt) * Math.PI) / 180);
  const shadowOffsetX = $derived(
    Math.cos(shadowRadians) + Math.sin(shadowRadians),
  );
  const shadowOffsetY = $derived(
    Math.cos(shadowRadians) - Math.sin(shadowRadians),
  );

  let animatedTurn = $state(0);
  let previousTurn: CardTurn = 0;

  // A pre-effect updates the angle before the DOM, so a freshly mounted card does not animate from zero.
  $effect.pre(() => {
    if (turn === previousTurn) {
      return;
    }

    // CSS interpolates the numeric angle, so a direct 270 to 0 change would spin backwards. Adding the step keeps a tap turn clockwise. A three-quarter step only comes from a clue tap that turns the board the short way counterclockwise under a pool card on the guess screen, so it goes one quarter back instead of spinning most of the way round.
    const clockwiseStep = (turn - previousTurn + 360) % 360;
    animatedTurn += clockwiseStep === 270 ? -90 : clockwiseStep;
    previousTurn = turn;
  });
</script>

<svelte:element
  this={interactive ? "button" : "div"}
  type={interactive ? "button" : undefined}
  role={interactive ? "button" : undefined}
  class="word-card"
  class:interactive
  class:dragging
  style:--word-card-size={cardSize}
  style:--word-card-font-size={cardFontSize}
  style:--card-shadow-x={shadowOffsetX}
  style:--card-shadow-y={shadowOffsetY}
  {onpointerdown}
  bind:this={card}
>
  <div class="face" style:transform={`rotate(${tilt}deg)`}>
    <!-- The wrapper carries the shadow so it can sit in the tilted face's coordinates and stay outside the turning card. The angle is set here rather than on .word-card because the registered property does not inherit. -->
    <div
      class="turn-frame"
      style:--card-shadow-angle={`${shadowRotation + tilt}deg`}
    >
      <div
        class="turn"
        bind:this={turningFace}
        style:transform={`rotate(${animatedTurn}deg)`}
      >
        {#each edges as edge, index (edge.name)}
          <div
            class="edge"
            class:outer={outerEdges.includes(edge.name)}
            style:--word-scale={wordScales[index]}
            style:transform={`rotate(${edge.rotation}deg)`}
          >
            {words[edge.name]}
          </div>
        {/each}

        <div class="clover">
          <!-- The owner asked for a larger clover: 36px on a 118px card. The words sit about 19px in from each edge, so above about 40px the clover would crowd them. -->
          <CloverMark
            size="calc(var(--word-card-unit, 12px) * 36 / 12)"
            colour="var(--colour-clover)"
          />
        </div>
      </div>
    </div>

    <!-- Measures words in the card's word font, outside the turning and tilting layers, so the widths do not depend on how the card is shown. -->
    <span class="measure" bind:this={measurer}></span>

    {#if nameTag}
      <div class="name-tag" style:background={tagColour}>{nameTag}</div>
    {/if}

    {#if showTick || showCross}
      <div
        class="mark"
        class:tick={showTick}
        class:cross={showCross}
        style:transform={`rotate(${-shadowRotation}deg)`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--colour-white)"
          stroke-width="4"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          {#if showCross}
            <path d="M6 6l12 12M18 6L6 18"></path>
          {:else}
            <path d="M4 12.5l5.5 5.5L20 6.5"></path>
          {/if}
        </svg>
      </div>
      <!-- The icon is decorative, so screen readers get the result as text. -->
      <span class="visually-hidden">{showCross ? "Wrong." : "Correct."}</span>
    {/if}
  </div>
</svelte:element>

<style>
  .word-card {
    /* Everything on the card except the words was drawn against the 12px word size of a 118px card. The words have their own base size now and shrink to fit, so the clover, the border radius, the name tag, the result mark and the shadow keep that 12px unit and stay as they were. */
    --word-card-unit: calc(var(--word-card-font-size, 14px) * 12 / 14);
    position: relative;
    flex: none;
    width: var(--word-card-size, 118px);
    height: var(--word-card-size, 118px);
    padding: 0;
    border: 0;
    border-radius: calc(var(--word-card-unit, 12px) * 14 / 12);
    overflow: visible;
    background: transparent;
    color: inherit;
    font: inherit;
  }

  .word-card.interactive {
    cursor: grab;
    touch-action: none;
    user-select: none;
  }

  .word-card.interactive:active {
    cursor: grabbing;
  }

  .word-card.dragging {
    visibility: hidden;
  }

  .face {
    position: absolute;
    inset: 0;
    transition: transform 250ms ease;
  }

  /* Registered so the browser can interpolate the angle during the board's 250ms turn. Without the registration the var() would keep today's number, but still jump when the turn starts. */
  @property --card-shadow-angle {
    syntax: "<angle>";
    inherits: false;
    initial-value: 0deg;
  }

  /* The wrapping layer is where the shadow lives, so the shadow can follow the turning card's outline without rotating with it. The numeric filter stays as the fallback, so a browser that cannot parse cos()/sin() keeps the old shadow instead of losing it entirely. */
  .turn-frame {
    --card-shadow-scale: calc(var(--word-card-unit, 12px) * 3 / 12);
    position: absolute;
    inset: 0;
    filter: drop-shadow(
      calc(var(--card-shadow-scale) * var(--card-shadow-x, 1))
        calc(var(--card-shadow-scale) * var(--card-shadow-y, 1)) 0
        var(--colour-ink)
    );
    /* Matches CloverBoard's turn, so the shadow stays at the screen's bottom right throughout the animation. */
    transition: --card-shadow-angle 250ms ease;
  }

  /* The trig filter cannot sit after the fallback in the same rule: the Lightning CSS transform run by the build removes the first of two declarations for the same property, which would drop the fallback from the bundle. A feature query keeps both declarations, and states the support check outright instead of relying on parse order. */
  @supports (filter: drop-shadow(calc(cos(0deg) * 1px) 0 0 black)) {
    .turn-frame {
      filter: drop-shadow(
        calc(
            cos(var(--card-shadow-angle, 0deg)) * var(--card-shadow-scale) +
              sin(var(--card-shadow-angle, 0deg)) * var(--card-shadow-scale)
          )
          calc(
            cos(var(--card-shadow-angle, 0deg)) * var(--card-shadow-scale) -
              sin(var(--card-shadow-angle, 0deg)) * var(--card-shadow-scale)
          )
          0 var(--colour-ink)
      );
    }
  }

  .turn {
    position: absolute;
    inset: 0;
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: calc(var(--word-card-unit, 12px) * 14 / 12);
    transition: transform 250ms ease;
  }

  @media (prefers-reduced-motion: reduce) {
    .face,
    .turn,
    .turn-frame,
    .mark {
      transition: none;
    }
  }

  /* The measurer shares the text styles of an edge, so a measured width is the width the word has on the card. */
  .edge,
  .measure {
    padding-top: calc(var(--word-card-unit, 12px) * 7 / 12);
    font-family: var(--font-display);
    font-weight: 800;
    line-height: 1;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }

  .edge {
    position: absolute;
    inset: 0;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    color: var(--colour-ink-muted);
    font-size: calc(var(--word-card-font-size, 14px) * var(--word-scale, 1));
  }

  /* Absolutely positioned and hidden, never transformed: the card and the board can be mid-turn while a word is measured, and a transformed element would report a rotated width. */
  .measure {
    position: absolute;
    top: 0;
    left: 0;
    visibility: hidden;
    font-size: var(--word-card-font-size, 14px);
  }

  .edge.outer {
    color: var(--colour-ink);
  }

  .clover {
    position: absolute;
    inset: 0;
    display: flex;
    justify-content: center;
    align-items: center;
  }

  /* The 2px in the name tag and mark offsets is the card border's width. The border moved from .face to the turning layer, so these offsets now start from the outer edge and add the border to stay where they were. */
  .name-tag {
    position: absolute;
    top: calc(var(--word-card-unit, 12px) * -12 / 12 + 2px);
    left: calc(var(--word-card-unit, 12px) * 8 / 12 + 2px);
    padding: 1px calc(var(--word-card-unit, 12px) * 8 / 12);
    background: var(--colour-lilac);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-pill);
    color: var(--colour-ink);
    font-size: calc(var(--word-card-unit, 12px) * 11 / 12);
    font-weight: 700;
    line-height: 1.2;
    white-space: nowrap;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    border: 0;
  }

  .mark {
    position: absolute;
    top: calc(var(--word-card-unit, 12px) * -9 / 12 + 2px);
    right: calc(var(--word-card-unit, 12px) * -9 / 12 + 2px);
    width: calc(var(--word-card-unit, 12px) * 28 / 12);
    height: calc(var(--word-card-unit, 12px) * 28 / 12);
    display: flex;
    justify-content: center;
    align-items: center;
    border: 2px solid var(--colour-ink);
    border-radius: 50%;
    /* The counter-rotation must animate exactly like the board's turn in CloverBoard, so the icon stays upright during the turn too. */
    transition: transform 250ms ease;
  }

  .mark.tick {
    background: var(--colour-success);
  }

  .mark.cross {
    background: var(--colour-danger);
  }

  .mark svg {
    width: calc(var(--word-card-unit, 12px) * 14 / 12);
    height: calc(var(--word-card-unit, 12px) * 14 / 12);
  }
</style>
