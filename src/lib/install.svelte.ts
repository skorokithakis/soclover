// Chromium fires beforeinstallprompt once the app becomes installable, which happens before the Join screen mounts. This module listens while the app starts, keeps the event, and exposes it reactively so the screen can offer the install button later.

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

const DISMISS_STORAGE_KEY = "soclover.installDismissed";

// The display mode only changes with a reload, so this does not need to be reactive.
const runningStandalone = window.matchMedia(
  "(display-mode: standalone)",
).matches;

let installEvent = $state<BeforeInstallPromptEvent | null>(null);
let dismissed = $state(localStorage.getItem(DISMISS_STORAGE_KEY) === "true");
let installed = $state(false);

window.addEventListener("beforeinstallprompt", (event) => {
  // Chromium shows its own install mini-infobar unless the event is cancelled, and the screen offers the install action instead.
  event.preventDefault();
  installEvent = event as BeforeInstallPromptEvent;
});

window.addEventListener("appinstalled", () => {
  installed = true;
  installEvent = null;
});

function hidden(): boolean {
  return dismissed || installed || runningStandalone;
}

export const installPrompt = {
  get canInstall(): boolean {
    return !hidden() && installEvent !== null;
  },
  get visible(): boolean {
    return !hidden() && (installEvent !== null || isIosSafari());
  },
};

export function promptInstall(): void {
  if (installEvent === null) {
    return;
  }
  // Chromium allows prompt() once per event, so the action goes away as the dialog opens rather than waiting to learn the answer.
  const event = installEvent;
  installEvent = null;
  void event.prompt();
}

export function dismissInstallPrompt(): void {
  dismissed = true;
  localStorage.setItem(DISMISS_STORAGE_KEY, "true");
}

// iOS has no install event, so it is the one platform the prompt has to recognise from the user agent. The text only applies to Safari, because only Safari adds the page as a standalone app.
function isIosSafari(): boolean {
  const userAgent = navigator.userAgent;
  // iPadOS reports a Macintosh user agent, and only the touch points tell it apart from a Mac.
  const isIos =
    /iPhone|iPad|iPod/.test(userAgent) ||
    (/Macintosh/.test(userAgent) && navigator.maxTouchPoints > 1);
  if (!isIos) {
    return false;
  }
  // A page opened from the home screen is already installed, whatever the display mode reports.
  if ((navigator as Navigator & { standalone?: boolean }).standalone === true) {
    return false;
  }
  // Most iOS browsers and in-app browsers, like the Google app, carry the Safari token too. Only Safari also sends Version/, and the other browsers' own tokens are excluded in case they add it.
  return (
    /Version\/.*Safari\//.test(userAgent) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent)
  );
}
