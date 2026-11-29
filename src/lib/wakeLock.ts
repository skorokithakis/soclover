// Phones dim and lock the screen while players read clues or think, and the game should stay visible for as long as the player is in a room.

// The environment has no Screen Wake Lock API in some embedded browsers, and the round works without one.
const supported = "wakeLock" in navigator;

// The effect in App.svelte, the visibility listener, and the interaction listeners can all ask for the lock, and a request can still be in flight while another arrives. Requests are chained so the newer state is applied after the older request settles instead of racing it.
let pendingWork: Promise<void> = Promise.resolve();
let wanted = false;
let sentinel: WakeLockSentinel | null = null;

export function keepScreenOn(active: boolean): void {
  // The effect re-runs on every change to the room, so an unchanged state must not release and request the lock again.
  if (!supported || active === wanted) {
    return;
  }
  wanted = active;
  schedule();
}

function schedule(): void {
  pendingWork = pendingWork.then(reconcile, reconcile);
}

async function reconcile(): Promise<void> {
  if (!wanted) {
    const lock = sentinel;
    sentinel = null;
    if (lock !== null) {
      await lock.release();
    }
    return;
  }

  // The browser releases the lock itself when the page is hidden, and nothing listens for that, so a released sentinel does not count as held.
  if (sentinel !== null) {
    if (!sentinel.released) {
      return;
    }
    sentinel = null;
  }

  // A hidden page refuses the request, and the visibility listener asks again once the page is visible.
  if (document.visibilityState !== "visible") {
    return;
  }

  let lock: WakeLockSentinel;
  try {
    lock = await navigator.wakeLock.request("screen");
  } catch (error) {
    // Battery saver or the site's permissions refuse the request with NotAllowedError, and a hidden page or a document that is not fully active refuses it with InvalidStateError. The screen then dims as usual, which the round survives.
    if (
      error instanceof Error &&
      (error.name === "NotAllowedError" || error.name === "InvalidStateError")
    ) {
      return;
    }
    throw error;
  }

  // The player can leave the room while the request is in flight, and the lock must not outlive the room.
  if (!wanted) {
    await lock.release();
    return;
  }

  sentinel = lock;
}

function hasLiveLock(): boolean {
  return sentinel !== null && !sentinel.released;
}

// WebKit refuses the first request unless it comes from transient user activation (WebKit bug 255363), and the request here usually follows async network work or an automatic restore, so the page listens for a real interaction and asks again. WebKit makes the lock sticky after one success, so later requests from visibilitychange need no activation.
function requestOnInteraction(): void {
  if (wanted && !hasLiveLock()) {
    schedule();
  }
}

if (supported) {
  document.addEventListener("pointerdown", requestOnInteraction, {
    passive: true,
  });
  document.addEventListener("keydown", requestOnInteraction, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && wanted) {
      // The browser drops the lock while the page is hidden, so a page that comes back has to request it again.
      schedule();
    }
  });
}
