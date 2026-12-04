// Phones lie face up on the table while the room plays, so a phase or clover that changes would go unnoticed. Every such change gives a short vibration and a soft chime, on the phone that wrote it as well. Skipping the phone that wrote the change was tried and dropped: when the last player locks the clues, every phone sends the same move to the guess phase, so every phone counted the change as its own and none of them cued.
import type { GameRecord } from "./room.svelte";

type GamePosition = Pick<GameRecord, "phase" | "current_index">;

// The pattern is two short pulses, so that it feels different from a notification and from the single pulse of some keyboards.
const VIBRATION_PATTERN = [100, 70, 100];

const VOLUME = 0.2;
const ATTACK_SECONDS = 0.01;
const NOTE_SECONDS = 0.3;
// Two sine notes a fourth apart. Each note fades in and out, because an oscillator that starts or stops at full volume makes an audible click.
const NOTES = [
  { frequency: 784, start: 0 },
  { frequency: 1047, start: 0.12 },
];

// iOS and Chrome play sound only from a context that was created or resumed while the browser saw a tap. The first tap in the page creates the context and every later tap resumes it, because iOS suspends the context after the page was in the background. The context is separate from the ones in sound.ts, which exist only for a transmission or a listening session and run at the sample rate ggwave needs.
// On an iPhone in silent mode, iOS mutes Web Audio, so the chime is silent there and the phone gets no cue at all (iOS has no vibration for web pages). The owner checked this on a real iPhone and chose to keep it: a phone on silent stays silent. Setting navigator.audioSession.type to "playback" would play through silent mode, but it stops the player's music for good and makes iOS refuse the microphone that the Listen button needs.
let context: AudioContext | null = null;

function unlockAudio(): void {
  if (context === null) {
    context = new AudioContext();
  }
  void context.resume();
}

// The HTML standard counts these events as user activation, and a pointerdown from a finger is not one of them. A key press is included so that a desktop player who never clicks also gets sound.
for (const eventName of ["pointerup", "click", "keydown"]) {
  document.addEventListener(eventName, unlockAudio, { passive: true });
}

// The phase and clover the room last showed. A null game resets it, so a room that is joined again starts silent like a room that was just loaded or restored.
let previousPosition: string | null = null;

// Call this for every game record that the room shows. The first record and every record that shows the same phase and clover as the previous one stay silent.
export function cueRoomMovedOn(game: GamePosition | null): void {
  const position = game === null ? null : `${game.phase}:${game.current_index}`;
  const movedOn =
    position !== null &&
    previousPosition !== null &&
    position !== previousPosition;
  previousPosition = position;
  if (!movedOn) {
    return;
  }

  if ("vibrate" in navigator) {
    navigator.vibrate(VIBRATION_PATTERN);
  }

  // Resuming a suspended context here would not be heard until the next tap, and the notes would then play at that tap, long after the room moved on. The next tap brings the context back, and the next change gets its chime.
  if (context === null || context.state !== "running") {
    return;
  }
  playChime(context);
}

function playChime(context: AudioContext): void {
  const start = context.currentTime;
  for (const note of NOTES) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const noteStart = start + note.start;
    oscillator.type = "sine";
    oscillator.frequency.value = note.frequency;
    oscillator.connect(gain).connect(context.destination);
    gain.gain.setValueAtTime(0, noteStart);
    gain.gain.linearRampToValueAtTime(VOLUME, noteStart + ATTACK_SECONDS);
    gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + NOTE_SECONDS);
    oscillator.start(noteStart);
    oscillator.stop(noteStart + NOTE_SECONDS);
  }
}
