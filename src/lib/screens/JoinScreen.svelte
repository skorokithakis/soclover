<script lang="ts">
  import { onDestroy } from "svelte";
  import Button from "../components/Button.svelte";
  import ConfirmDialog from "../components/ConfirmDialog.svelte";
  import HowToPlayButton from "../components/HowToPlayButton.svelte";
  import PageFrame from "../components/PageFrame.svelte";
  import WordCard from "../components/WordCard.svelte";
  import {
    createRoom,
    getStoredName,
    joinRoom,
    RoomError,
  } from "../room.svelte";
  import {
    dismissInstallPrompt,
    installPrompt,
    promptInstall,
  } from "../install.svelte";
  import { parseRoomCode } from "../roomCode";
  import type { Language } from "../rules";
  import { listen } from "../sound";

  const languages: { value: Language; label: string }[] = [
    { value: "en", label: "EN" },
    { value: "el", label: "EL" },
  ];

  interface JoinAttempt {
    code: string;
    name: string;
  }

  let code = $state(readCodeFromUrl());
  let name = $state(getStoredName());
  let language = $state<Language>("en");
  let errorMessage = $state("");
  let busy = $state(false);
  let listening = $state(false);
  let stopListening: (() => void) | null = null;
  // The attempt whose name the room already holds. Editing the fields or accepting a new code while the lookup runs must not change what the prompt describes or what the confirm joins, so the submitted values live here until the player answers.
  let pendingJoin = $state<JoinAttempt | null>(null);

  const canJoin = $derived(code.length === 5 && name.trim() !== "");
  const canCreate = $derived(name.trim() !== "");

  // Leaving the screen while the microphone is open would otherwise keep the stream alive and leave the phone listening.
  onDestroy(() => {
    stopListening?.();
    stopListening = null;
  });

  function toggleListening(): void {
    if (listening) {
      stopListening?.();
      stopListening = null;
      listening = false;
      return;
    }

    errorMessage = "";
    stopListening = listen(
      (received) => {
        code = received;
        listening = false;
        stopListening = null;
        // Only a code heard by sound joins without a tap. The receiver has already checked it, so it cannot be a half-typed code, and the player asked for the join by tapping Listen. An empty name leaves the join to the player. An open "already in this room" dialog still waits for the player's answer, so the heard code must not start a second join behind it.
        if (pendingJoin === null) {
          void submitJoin();
        }
      },
      () => {
        listening = false;
        stopListening = null;
        errorMessage = "Microphone access was refused. Type the code instead.";
      },
      () => {
        listening = false;
        stopListening = null;
      },
    );
    listening = true;
  }

  async function handleJoin(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    await submitJoin();
  }

  async function submitJoin(): Promise<void> {
    if (busy || !canJoin) {
      return;
    }

    const attempt: JoinAttempt = { code, name: name.trim() };
    await runRequest(() => joinWithName(attempt, false), attempt);
  }

  async function handleJoinExisting(): Promise<void> {
    const confirmed = pendingJoin;
    if (confirmed === null || busy) {
      return;
    }
    // Closing the dialog before the request keeps a second tap from starting another join.
    pendingJoin = null;

    await runRequest(() => joinWithName(confirmed, true));
  }

  async function joinWithName(
    attempt: JoinAttempt,
    joinExisting: boolean,
  ): Promise<void> {
    await joinRoom(attempt.code, attempt.name, { joinExisting });
    // The code has done its work, and a reload should restore the room instead of trying to join it again.
    history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search,
    );
  }

  async function handleCreate(): Promise<void> {
    if (busy || !canCreate) {
      return;
    }

    await runRequest(() => createRoom(name, language));
  }

  async function runRequest(
    action: () => Promise<void>,
    attempt: JoinAttempt | null = null,
  ): Promise<void> {
    errorMessage = "";
    busy = true;

    try {
      await action();
    } catch (error) {
      if (!(error instanceof RoomError)) {
        throw error;
      }
      if (error.failure === "name-exists" && attempt !== null) {
        pendingJoin = attempt;
        return;
      }
      errorMessage = error.message;
    } finally {
      busy = false;
    }
  }

  function normalizeCode(value: string): string {
    return value
      .toUpperCase()
      .replace(/[^A-Z]/g, "")
      .slice(0, 5);
  }

  function readCodeFromUrl(): string {
    return parseRoomCode(window.location.hash) ?? "";
  }

  function handleCodeInput(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const normalized = normalizeCode(input.value);
    // The browser has already put the rejected character in the field, so both the field and the state need the filtered value.
    input.value = normalized;
    code = normalized;
  }
</script>

<!-- The join screen has no top bar, so its "?" button sits in the title. -->
<PageFrame layout="fixed" gap={18}>
  {#snippet stage()}
    <div class="cards" aria-hidden="true">
      <div class="back-card">
        <WordCard
          tilt={-9}
          words={{
            top: "RIVER",
            right: "PILOT",
            bottom: "WOOL",
            left: "CANDLE",
          }}
        />
      </div>
      <WordCard
        tilt={7}
        words={{
          top: "ROCKET",
          right: "SCARF",
          bottom: "TREASURE",
          left: "MOON",
        }}
      />
    </div>

    <div class="intro">
      <div class="intro-head">
        <h1>So Clover</h1>
        <HowToPlayButton />
      </div>
      <p>A word game for 2 to 16 players. Each player uses their own phone.</p>
    </div>
  {/snippet}

  {#snippet rest()}
    <form class="form" onsubmit={handleJoin}>
      <div class="field">
        <label for="player-name">Your name</label>
        <input
          id="player-name"
          class="input"
          type="text"
          bind:value={name}
          maxlength={20}
          autocomplete="name"
        />
        <!-- Both Join room and Make a new room stay disabled while the name is empty, and without this line nothing on the screen says why. -->
        {#if name.trim() === ""}
          <p class="name-hint">Type your name to join or make a room.</p>
        {/if}
      </div>

      <div class="field">
        <label for="room-code">Room code</label>
        <div class="code-row">
          <input
            id="room-code"
            class="input code"
            type="text"
            value={code}
            maxlength={5}
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            oninput={handleCodeInput}
          />
          <Button
            variant={listening ? "primary" : "secondary"}
            size="compact"
            onclick={toggleListening}
          >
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
              <rect x="9" y="2" width="6" height="12" rx="3"></rect>
              <path d="M5 10v1a7 7 0 0 0 14 0v-1"></path>
              <path d="M12 18v4"></path>
              <path d="M8 22h8"></path>
            </svg>
            {listening ? "Stop listening" : "Listen"}
          </Button>
        </div>
      </div>

      <Button type="submit" variant="primary" disabled={busy || !canJoin}>
        Join room
      </Button>
    </form>

    {#if errorMessage !== ""}
      <p class="error" role="alert">{errorMessage}</p>
    {/if}

    <div class="divider">
      <div class="divider-line"></div>
      or
      <div class="divider-line"></div>
    </div>

    <div class="new-room">
      <div class="languages" role="group" aria-label="Language">
        {#each languages as option (option.value)}
          <button
            type="button"
            class="language"
            class:selected={language === option.value}
            aria-pressed={language === option.value}
            disabled={busy}
            onclick={() => (language = option.value)}
          >
            {option.label}
          </button>
        {/each}
      </div>

      <div class="new-room-button">
        <Button
          variant="secondary"
          disabled={busy || !canCreate}
          onclick={handleCreate}
        >
          Make a new room
        </Button>
      </div>
    </div>

    <div class="spacer"></div>

    {#if installPrompt.visible}
      <div class="install">
        <div class="install-head">
          <p class="install-text">
            {#if installPrompt.canInstall}
              Install the app to play full screen.
            {:else}
              Tap Share, then Add to Home Screen.
            {/if}
          </p>
          <button
            type="button"
            class="install-dismiss"
            aria-label="Dismiss install prompt"
            onclick={dismissInstallPrompt}
          >
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
            >
              <path d="M5 5l14 14"></path>
              <path d="M19 5L5 19"></path>
            </svg>
          </button>
        </div>
        {#if installPrompt.canInstall}
          <Button size="compact" onclick={promptInstall}>Install app</Button>
        {/if}
      </div>
    {/if}
  {/snippet}
</PageFrame>

{#if pendingJoin !== null}
  <ConfirmDialog
    title={`${pendingJoin.name} is already in this room. Join as ${pendingJoin.name}?`}
    confirmLabel={`Join as ${pendingJoin.name}`}
    cancelLabel="Cancel"
    onconfirm={handleJoinExisting}
    oncancel={() => (pendingJoin = null)}
  />
{/if}

<style>
  .cards {
    height: 150px;
    display: flex;
    justify-content: center;
    align-items: center;
  }

  .back-card {
    margin-right: -18px;
  }

  .intro {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-8);
  }

  .intro-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--spacing-12);
  }

  .intro h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(46px, 15.4vw, 60px);
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 0.95;
  }

  .intro p {
    margin: 0;
    color: var(--colour-ink-secondary);
    font-size: 16px;
    line-height: 1.4;
  }

  .form {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-6);
  }

  /* The same treatment as the one-word hint on the clue screen: the danger red is too light on the page green for small text. */
  .name-hint {
    margin: 0;
    color: var(--colour-ink);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.3;
  }

  .field label {
    color: var(--colour-ink-secondary);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .input {
    width: 100%;
    height: 58px;
    padding: 0 16px;
    background: var(--colour-surface);
    color: var(--colour-ink);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-card);
    font-family: var(--font-display);
    font-size: 24px;
    font-weight: 800;
  }

  .code-row {
    display: flex;
    gap: var(--spacing-10);
  }

  .code-row .input {
    flex: 1;
    min-width: 0;
    width: auto;
  }

  .code-row :global(.button) {
    height: 58px;
  }

  .code {
    letter-spacing: 0.3em;
    text-transform: uppercase;
  }

  .input:focus-visible {
    outline: 3px solid var(--colour-yellow);
    outline-offset: 2px;
  }

  .error {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    line-height: 1.35;
  }

  .spacer {
    flex-grow: 1;
  }

  .divider {
    display: flex;
    align-items: center;
    gap: var(--spacing-12);
    color: var(--colour-ink-secondary);
    font-size: 13px;
    font-weight: 600;
  }

  .divider-line {
    flex-grow: 1;
    height: 2px;
    background: var(--colour-clover);
  }

  .new-room {
    display: flex;
    gap: var(--spacing-10);
  }

  .languages {
    flex: none;
    display: flex;
    overflow: hidden;
    background: var(--colour-surface);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-button);
    box-shadow: var(--shadow-button);
  }

  .language {
    width: 34px;
    padding: 0;
    background: transparent;
    border: 0;
    color: var(--colour-ink);
    font-family: var(--font-display);
    font-size: 14px;
    font-weight: 800;
    cursor: pointer;
  }

  .language.selected {
    background: var(--colour-yellow);
  }

  .language + .language {
    border-left: 2px solid var(--colour-ink);
  }

  .language:disabled {
    color: var(--colour-disabled-ink);
    cursor: not-allowed;
  }

  .language:focus-visible {
    outline: 3px solid var(--colour-yellow);
    outline-offset: -3px;
  }

  .new-room-button {
    flex: 1;
    display: grid;
  }

  @media (max-width: 350px) {
    .new-room-button :global(.button) {
      padding: 0 var(--spacing-14);
      font-size: 16px;
    }
  }

  .install {
    display: grid;
    gap: var(--spacing-10);
    padding: var(--spacing-10) var(--spacing-12);
    background: var(--colour-yellow);
    border: 2px solid var(--colour-ink);
    border-radius: var(--radius-card);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.3;
  }

  .install-head {
    display: flex;
    align-items: flex-start;
    gap: var(--spacing-10);
  }

  .install-text {
    flex: 1;
    margin: 0;
    padding-top: 4px;
  }

  .install-dismiss {
    flex: none;
    width: 28px;
    height: 28px;
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 0;
    background: transparent;
    border: 2px solid var(--colour-ink);
    border-radius: 50%;
    color: var(--colour-ink);
    cursor: pointer;
  }

  .install-dismiss:focus-visible {
    outline: 3px solid var(--colour-white);
    outline-offset: 2px;
  }
</style>
