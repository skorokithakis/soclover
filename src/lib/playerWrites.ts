// The write queue is a plain class so that its ordering and merge rules can be tested without a browser. The room module supplies the PocketBase write, the local preview and the post-drain refresh.
interface PlayerWriteQueueOptions<Change, Record> {
  write: (change: Change) => Promise<Record>;
  /** Combines a change with the newer one that arrived while it waited, in place of the default shallow merge. */
  merge?: (pending: Change | null, next: Change) => Change;
  /**
   * A refusal the caller predicted, such as a compare-and-set rule the record has already moved past. The caller gets no error, but the record is still read again so the preview snaps back.
   */
  isRefusal?: (change: Change, error: unknown) => boolean;
  /** Applies the server's response only when no later change is waiting behind it. */
  apply: (record: Record) => void;
  /** Runs once the queue empties, and may read the stored record first. The queue counts that read as still settling. */
  onDrain: (result: {
    skippedEvent: boolean;
    error: unknown | null;
  }) => void | Promise<void>;
  /**
   * Runs once the queue has nothing left to do, including the read that onDrain may start. A caller that gates an action on queue state reads that state outside the reactive graph, so it needs a signal to check the gate again.
   */
  onSettled?: () => void;
}

interface Waiter<Record> {
  resolve: (record: Record | null) => void;
  reject: (error: unknown) => void;
}

function mergeChanges<Change extends object>(
  pending: Change | null,
  next: Change,
): Change {
  return pending === null ? { ...next } : { ...pending, ...next };
}

export class PlayerWriteQueue<Change extends object, Record> {
  private inFlight = false;
  private pendingChange: Change | null = null;
  private currentWaiters: Waiter<Record>[] = [];
  private pendingWaiters: Waiter<Record>[] = [];
  private skippedEvent = false;
  private drainRefresh: Promise<void> | null = null;

  constructor(
    private readonly options: PlayerWriteQueueOptions<Change, Record>,
  ) {}

  get busy(): boolean {
    return this.inFlight || this.pendingChange !== null;
  }

  // A failed write leaves the preview ahead of the server until the drain has read the stored record, and a caller that acts on that preview in the meantime can move the room on from a discarded state.
  get refreshing(): boolean {
    return this.drainRefresh !== null;
  }

  // A realtime event for this record arrived while the local view was ahead of the server.
  markEventSkipped(): void {
    this.skippedEvent = true;
  }

  enqueue(change: Change): Promise<Record | null> {
    if (this.inFlight) {
      this.pendingChange = this.options.merge
        ? this.options.merge(this.pendingChange, change)
        : mergeChanges(this.pendingChange, change);
      return new Promise<Record | null>((resolve, reject) => {
        this.pendingWaiters.push({ resolve, reject });
      });
    }

    this.inFlight = true;
    return new Promise<Record | null>((resolve, reject) => {
      this.currentWaiters = [{ resolve, reject }];
      void this.flush(change);
    });
  }

  private async flush(change: Change): Promise<void> {
    try {
      const record = await this.options.write(change);
      const pending = this.pendingChange;

      // A pending change is already visible locally and contains newer absolute values, so applying this intermediate server response would make the card jump back.
      if (pending === null) {
        this.options.apply(record);
      }

      const current = this.currentWaiters;
      this.currentWaiters = [];
      for (const waiter of current) {
        waiter.resolve(record);
      }

      if (pending !== null) {
        this.pendingChange = null;
        this.currentWaiters = this.pendingWaiters;
        this.pendingWaiters = [];
        void this.flush(pending);
        return;
      }

      this.inFlight = false;
      const skippedEvent = this.skippedEvent;
      this.skippedEvent = false;
      this.drain({ skippedEvent, error: null });
    } catch (error) {
      // A failed write cancels everything queued behind it, because the server state is now the only trustworthy base for the next attempt.
      const refused = this.options.isRefusal?.(change, error) === true;
      const waiters = [...this.currentWaiters, ...this.pendingWaiters];
      this.currentWaiters = [];
      this.pendingWaiters = [];
      this.pendingChange = null;
      this.inFlight = false;
      this.skippedEvent = false;

      for (const waiter of waiters) {
        if (refused) {
          waiter.resolve(null);
        } else {
          waiter.reject(error);
        }
      }
      this.drain({ skippedEvent: false, error });
    }
  }

  private drain(result: {
    skippedEvent: boolean;
    error: unknown | null;
  }): void {
    const refresh = this.options.onDrain(result);
    if (refresh === undefined) {
      // A read that an earlier drain started can still be on the wire. That read owns the settling, so this drain must not report the queue settled before it finishes.
      if (this.drainRefresh === null) {
        this.options.onSettled?.();
      }
      return;
    }
    // A newer drain can start while an older read is still on the wire, so its promise replaces the older one in this slot. The older read must not clear the slot or report the queue settled when it finishes, or it would lift a gate that the newer read is still holding.
    let settled: Promise<void>;
    settled = refresh.finally(() => {
      if (this.drainRefresh !== settled) {
        return;
      }
      this.drainRefresh = null;
      this.options.onSettled?.();
    });
    this.drainRefresh = settled;
  }
}
