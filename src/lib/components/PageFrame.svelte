<script lang="ts">
  import type { Snippet } from "svelte";

  interface BaseProps {
    children?: Snippet;
    topBar?: Snippet;
    stage?: Snippet;
    rest?: Snippet;
    gap?: number;
  }

  // "board" sizes the columns from the clover board; "fixed" gives two phone-width columns for screens without a board. The fixed grid has no lead area, so a lead snippet would create an implicit third column; only the board layout can take one.
  type Props = BaseProps &
    (
      | { layout?: "board"; lead?: Snippet }
      | { layout: "fixed"; lead?: undefined }
    );

  let {
    children,
    topBar,
    lead,
    stage,
    rest,
    layout = "board",
    gap = 16,
  }: Props = $props();

  const grouped = $derived(
    lead !== undefined || stage !== undefined || rest !== undefined,
  );
</script>

<main class="page">
  <div
    class="screen"
    class:grouped
    class:layout-fixed={layout === "fixed"}
    style:--screen-gap={`${gap}px`}
  >
    {#if grouped}
      {#if topBar !== undefined}
        <div class="bar">{@render topBar()}</div>
      {/if}
      {#if lead !== undefined}
        <div class="lead">{@render lead()}</div>
      {/if}
      {#if stage !== undefined}
        <div class="stage">{@render stage()}</div>
      {/if}
      {#if rest !== undefined}
        <div class="rest">{@render rest()}</div>
      {/if}
    {:else}
      {@render children?.()}
    {/if}
  </div>
</main>

<style>
  .page {
    min-height: 100svh;
    /* The turning board's corners reach past its box and briefly make the document taller, which flashes a scroll bar and shifts the centred layout. Clipping at the page, not at the stage, lets the board reach beyond the stage during the turn without making the document larger. It is clip rather than hidden so the page does not become a scroll container. */
    overflow: clip;
    background: var(--colour-page);
    color: var(--colour-ink);
    font-family: var(--font-body);
  }

  .screen {
    width: 100%;
    max-width: var(--column-size);
    /* The small viewport height (toolbars shown) rather than 100dvh: on Vivaldi for Android, 100dvh was taller than the visible area, so the main action pinned to the bottom fell below the edge of the screen. The cost is a gap under the action while the browser hides its toolbars. */
    min-height: 100svh;
    margin: 0 auto;
    padding: var(--spacing-20) 15px;
    display: flex;
    flex-direction: column;
    gap: var(--screen-gap);
  }

  /* The wrappers stay out of the way on a phone, so the groups' children keep their places in the one column. */
  .bar,
  .lead,
  .stage,
  .rest {
    display: contents;
  }

  @media (min-width: 1000px) {
    /* Grouped screens split the page into a stage on the left and a right column. A screen without groups keeps the base phone column in the middle of the page. */
    .screen.grouped {
      /* The board and the three pool cards in the right column, with the page padding, the column gap and the pool gaps. The extra room keeps the pool from wrapping on a fraction of a pixel. */
      max-width: calc(var(--board-size) * 1.9 + 106px);
      padding: var(--spacing-24);
      display: grid;
      grid-template-columns: var(--board-size) minmax(0, 1fr);
      grid-template-rows: auto auto 1fr;
      grid-template-areas:
        "bar bar"
        "stage lead"
        "stage rest";
      column-gap: var(--spacing-24);
      row-gap: var(--screen-gap);
    }

    /* Screens without a board get two phone-width columns that do not grow with the window. Their right side sits in one group, so a lead group is not needed. */
    .screen.grouped.layout-fixed {
      width: max-content;
      max-width: 100%;
      grid-template-columns: repeat(2, var(--column-size));
      grid-template-rows: auto auto;
      grid-template-areas:
        "bar bar"
        "stage rest";
      /* The rows and columns keep their content height, so the top bar sits at the top and a short list does not leave the buttons at the bottom of the window. */
      align-content: start;
      align-items: start;
    }

    .bar {
      grid-area: bar;
      display: block;
    }

    /* Each group is its own flex column with the gap of the phone column, so its children keep their spacing, and a growing spacer or an automatic top margin still pins the main action to the bottom of the right column. */
    .lead,
    .stage,
    .rest {
      display: flex;
      flex-direction: column;
      gap: var(--screen-gap);
      min-width: 0;
    }

    .stage {
      grid-area: stage;
    }

    .lead {
      grid-area: lead;
    }

    .rest {
      grid-area: rest;
    }
  }
</style>
