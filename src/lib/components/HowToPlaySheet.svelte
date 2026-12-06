<script lang="ts">
  import { closeHowToPlay } from "../howToPlay.svelte";
  import IconButton from "./IconButton.svelte";

  // The owner wants the rules in English in every room for now, so this is the only screen that does not follow the language of the room.
  const steps = [
    {
      number: 1,
      title: "Write clues",
      text: "Your clover has four cards. Each leaf sits between two words. Write one word on each leaf that links those two words. Do not show anyone. Lock your clues when all four are done.",
    },
    {
      number: 2,
      title: "Guess the clovers",
      text: "The team looks at one clover at a time. Its four cards are mixed with one extra card. Put four cards back and turn them so the words match the clues. Drag a card to a slot, and tap a card to turn it. The author of the clover stays silent.",
    },
    {
      number: 3,
      title: "Score",
      text: "All four cards right on the first try: 6 points. If not, the right cards stay and the team gets a second try. Then each right card gives 1 point.",
    },
  ];

  const tips = [
    "A clue is one word. Hyphens are allowed.",
    "Turn the board to read your words the right way up.",
    "Play the room code as sound, or show the QR code, so friends can join.",
  ];

  interface Props {
    step: number | null;
  }

  let { step }: Props = $props();

  const headingId = $props.id();
  let dialog: HTMLDialogElement;

  // A native dialog in the top layer covers the whole screen and gives the sheet the browser's Escape handling and focus return to the "?" button, which a plain overlay would have to reproduce by hand. It leaves the screen behind it mounted, so a card being dragged on the guess screen is not dropped.
  $effect(() => {
    dialog.showModal();
    return () => {
      dialog.close();
    };
  });

  // The dialog closes before App drops it from the page. Removing an open dialog from the document does not give the focus back to the button that opened it, while closing it first does.
  function close(): void {
    dialog.close();
    closeHowToPlay();
  }

  function handleCancel(event: Event): void {
    // Escape closes the sheet through the shared state, so the sheet and its open state change together.
    event.preventDefault();
    close();
  }
</script>

<dialog
  bind:this={dialog}
  class="sheet"
  aria-labelledby={headingId}
  oncancel={handleCancel}
>
  <div class="sheet-column">
    <div class="sheet-header">
      <h2 id={headingId}>How to play</h2>
      <IconButton label="Close" onclick={close}>
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M6 6l12 12"></path>
          <path d="M18 6L6 18"></path>
        </svg>
      </IconButton>
    </div>

    <p class="intro">
      So Clover is a team game. Everyone wins or loses together.
    </p>

    {#each steps as stepItem (stepItem.number)}
      <div class="step" class:current={stepItem.number === step}>
        <div class="badge" aria-hidden="true">{stepItem.number}</div>
        <div class="step-body">
          <div class="step-heading">
            <h3>{stepItem.title}</h3>
            {#if stepItem.number === step}
              <span class="here-tag">You are here</span>
            {/if}
          </div>
          <p>{stepItem.text}</p>
        </div>
      </div>
    {/each}

    <div class="tips">
      <h3>Good to know</h3>
      <ul>
        {#each tips as tip (tip)}
          <li>{tip}</li>
        {/each}
      </ul>
    </div>
  </div>
</dialog>

<style>
  /* The browser gives a dialog a margin, a maximum size smaller than the window and its own padding, none of which a full-screen sheet wants. */
  .sheet {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    /* The same page padding as the screens, so the card has room around it on every side instead of touching the edges of the window. */
    padding: var(--spacing-20) 15px;
    border: 0;
    /* A short phone cannot show all three steps and the tips together, so the sheet scrolls instead of cutting the tips off. */
    overflow: auto;
    background: var(--colour-page);
    color: var(--colour-ink);
    font-family: var(--font-body);
  }

  /* The steps sit on the surface card, as in the mockup, and the card is limited to the width of the phone column, so its lines stay readable on a desktop. */
  .sheet-column {
    width: 100%;
    max-width: var(--column-size);
    margin: 0 auto;
    padding: var(--spacing-20);
    display: flex;
    flex-direction: column;
    gap: var(--spacing-14);
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: 20px;
    box-shadow: 4px 4px 0 var(--colour-ink);
  }

  .sheet-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--spacing-12);
  }

  .sheet-header h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 26px;
    font-weight: 800;
    line-height: 1.05;
  }

  .intro {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    line-height: 1.35;
  }

  .step {
    display: flex;
    gap: var(--spacing-12);
    padding: var(--spacing-12) var(--spacing-14);
    background: var(--colour-page);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-card);
  }

  /* The yellow stripe, the badge and the tag together mark the current step, so the mark survives for players who do not see the colour. */
  .step.current {
    background: var(--colour-surface);
    box-shadow:
      inset 8px 0 0 var(--colour-yellow),
      3px 3px 0 var(--colour-ink);
    padding-left: var(--spacing-20);
  }

  .badge {
    flex: none;
    width: 30px;
    height: 30px;
    display: flex;
    justify-content: center;
    align-items: center;
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: 50%;
    font-family: var(--font-display);
    font-size: 16px;
    font-weight: 800;
    line-height: 1;
  }

  .step.current .badge {
    background: var(--colour-yellow);
  }

  .step-body {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .step-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--spacing-8);
  }

  .step h3 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 18px;
    font-weight: 800;
    line-height: 1.15;
  }

  .here-tag {
    padding: 1px var(--spacing-8);
    background: var(--colour-yellow);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-pill);
    font-size: 11px;
    font-weight: 700;
    line-height: 1.3;
  }

  .step p {
    margin: 0;
    color: var(--colour-ink-secondary);
    font-size: 15px;
    line-height: 1.4;
  }

  .tips h3 {
    margin: 4px 0 var(--spacing-6);
    font-family: var(--font-display);
    font-size: 18px;
    font-weight: 800;
  }

  .tips ul {
    margin: 0;
    padding-left: var(--spacing-20);
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--colour-ink-secondary);
    font-size: 15px;
    line-height: 1.4;
  }

  .tips li::marker {
    color: var(--colour-logo);
  }
</style>
